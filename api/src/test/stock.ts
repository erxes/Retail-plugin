import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { failure } from './answers.ts';
import type { Catalog } from './catalog.ts';

// Core's stock for tests, as core keeps it for every plugin: each document's moves replaced whole
// by a version that only grows, reservations, lots taken first-to-expire, and the balances read
// from the moves.

const Line = z.object({
  productId: z.string(),
  branchId: z.string().optional(),
  departmentId: z.string().optional(),
  lotNumber: z.string().optional(),
  expiresOn: z.string().optional(),
  count: z.number().optional(),
  soonIn: z.number().optional(),
  soonOut: z.number().optional(),
});

const Replace = z.object({
  docType: z.string(),
  docId: z.string(),
  version: z.number(),
  date: z.string().optional(),
  requireStock: z.boolean().optional(),
  lines: z.array(Line),
});

interface Lot {
  id: string;
  productId: string;
  number: string;
  expiresOn: string | null;
  heldAt: string | null;
}

interface Move {
  id: string;
  productId: string;
  branchId: string | null;
  departmentId: string | null;
  lotId: string | null;
  count: number;
  soonIn: number;
  soonOut: number;
  date: string;
  createdAt: string;
  docType: string;
  docId: string;
  version: number;
  source: string;
}

export interface Stock {
  docs: Map<string, { version: number; moves: Move[] }>;
  lots: Map<string, Lot>;
}

export const newStock = (): Stock => ({ docs: new Map(), lots: new Map() });

const SOURCE = 'retail';

const today = () => new Date().toISOString().slice(0, 10);

const allMoves = (stock: Stock) => [...stock.docs.values()].flatMap((doc) => doc.moves);

/** A place is a branch and a department, either none. */
export interface Place {
  branchId: string | null;
  departmentId: string | null;
}

const samePlace = (one: Place, other: Place) =>
  one.branchId === other.branchId && one.departmentId === other.departmentId;

const placeOf = (move: { productId: string } & Place) =>
  `${move.productId}/${move.branchId ?? ''}/${move.departmentId ?? ''}`;

const lotOf = (stock: Stock, productId: string, number: string, expiresOn?: string) => {
  const found = [...stock.lots.values()].find(
    (lot) => lot.productId === productId && lot.number === number,
  );

  if (found) return found;

  const lot = { id: randomUUID(), productId, number, expiresOn: expiresOn ?? null, heldAt: null };

  stock.lots.set(lot.id, lot);

  return lot;
};

/** What a lot holds at a place now, every document's moves but one's. */
const inLot = (moves: Move[], lotId: string, place: Place) =>
  moves
    .filter((move) => move.lotId === lotId && samePlace(move, place))
    .reduce((sum, move) => sum + move.count, 0);

/** A line's moves: coming in to its lot, or going out of the lots that expire first. */
const movesOf = (
  stock: Stock,
  others: Move[],
  line: z.infer<typeof Line>,
  base: Omit<
    Move,
    'id' | 'productId' | 'branchId' | 'departmentId' | 'lotId' | 'count' | 'soonIn' | 'soonOut'
  >,
) => {
  const place = { branchId: line.branchId ?? null, departmentId: line.departmentId ?? null };

  const move = (lotId: string | null, count: number, more: Partial<Move> = {}): Move => ({
    ...base,
    id: randomUUID(),
    productId: line.productId,
    ...place,
    lotId,
    count,
    soonIn: 0,
    soonOut: 0,
    ...more,
  });

  const count = line.count ?? 0;
  const moves: Move[] = [];

  if (line.soonIn || line.soonOut)
    moves.push(move(null, 0, { soonIn: line.soonIn ?? 0, soonOut: line.soonOut ?? 0 }));

  if (count > 0 || (count < 0 && line.lotNumber)) {
    const lot = line.lotNumber
      ? lotOf(stock, line.productId, line.lotNumber, line.expiresOn)
      : null;

    if (count !== 0) moves.push(move(lot?.id ?? null, count));

    return moves;
  }

  let left = -count;

  const lots = [...stock.lots.values()]
    .filter(
      (lot) =>
        lot.productId === line.productId &&
        !lot.heldAt &&
        (!lot.expiresOn || lot.expiresOn >= today()),
    )
    .toSorted((one, other) => (one.expiresOn ?? '9999').localeCompare(other.expiresOn ?? '9999'));

  for (const lot of lots) {
    const take = Math.min(left, Math.max(0, inLot(others, lot.id, place)));

    if (take > 0) {
      moves.push(move(lot.id, -take));
      left -= take;
    }
  }

  if (left > 0) moves.push(move(null, -left));

  return moves;
};

/** On hand, reserved, expired and held of a product at a place, from moves. */
export const balanceOf = (stock: Stock, moves: Move[], productId: string, place: Place) => {
  const here = moves.filter((move) => move.productId === productId && samePlace(move, place));

  const inLots = (keep: (lot: Lot) => boolean) =>
    here
      .filter((move) => {
        const lot = move.lotId ? stock.lots.get(move.lotId) : undefined;

        return lot !== undefined && keep(lot);
      })
      .reduce((sum, move) => sum + move.count, 0);

  return {
    remainder: here.reduce((sum, move) => sum + move.count, 0),
    soonIn: here.reduce((sum, move) => sum + move.soonIn, 0),
    soonOut: here.reduce((sum, move) => sum + move.soonOut, 0),
    held: inLots((lot) => lot.heldAt !== null),
    expired: inLots((lot) => !lot.heldAt && lot.expiresOn !== null && lot.expiresOn < today()),
  };
};

const shortOf = (stock: Stock, before: Move[], after: Move[]) => {
  const places = new Set(after.map(placeOf));

  for (const key of places) {
    const [productId = '', branch = '', department = ''] = key.split('/');
    const place = { branchId: branch || null, departmentId: department || null };

    const diff = (moves: Move[], field: 'count' | 'soonOut') =>
      moves.filter((move) => placeOf(move) === key).reduce((sum, move) => sum + move[field], 0);

    const takes =
      diff(after, 'count') -
      diff(before, 'count') -
      (diff(after, 'soonOut') - diff(before, 'soonOut'));

    const now = balanceOf(stock, allMoves(stock), productId, place);
    const free = now.remainder - now.soonOut - now.expired - now.held;

    if (takes < 0 && free < 0) return { productId, ...place, remainder: free - takes };
  }

  return undefined;
};

/** Core's answer to `stockMoves.replace`. */
export const replace = async (stock: Stock, catalog: Catalog, request: Request) => {
  const input = Replace.parse(await request.json());
  const key = `${SOURCE}:${input.docType}:${input.docId}`;
  const before = stock.docs.get(key);

  if (before && input.version < before.version)
    return Response.json({ result: 'stale', data: [], moves: [] });

  if (before && input.version === before.version)
    return Response.json({ result: 'unchanged', data: [], moves: [] });

  const unknown = input.lines.find((line) => !catalog.products.has(line.productId));

  if (unknown) return failure(400, 'INVALID_PRODUCT', 'No such product', { id: unknown.productId });

  const others = allMoves(stock).filter(
    (move) => `${move.source}:${move.docType}:${move.docId}` !== key,
  );

  const now = new Date().toISOString();

  const base = {
    date: input.date ?? now,
    createdAt: now,
    docType: input.docType,
    docId: input.docId,
    version: input.version,
    source: SOURCE,
  };

  const moves = input.lines.flatMap((line) => movesOf(stock, others, line, base));

  stock.docs.set(key, { version: input.version, moves });

  const short = input.requireStock ? shortOf(stock, before?.moves ?? [], moves) : undefined;

  if (short) {
    if (before) stock.docs.set(key, before);
    else stock.docs.delete(key);

    return failure(409, 'INSUFFICIENT_STOCK', 'Not enough stock', short);
  }

  return Response.json({
    result: 'applied',
    data: [],
    moves: moves.map((move) => {
      const lot = move.lotId ? stock.lots.get(move.lotId) : undefined;

      return { ...move, lotNumber: lot?.number ?? null, expiresOn: lot?.expiresOn ?? null };
    }),
  });
};

export type { Move };
