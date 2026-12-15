import type { stockLines, stockMoves } from '#/db/schema.ts';
import { averageCost, type Balance, type Lot } from './ledger.ts';
import type { Shortage, StockKind } from './schemas.ts';

interface PostedDocument {
  kind: StockKind;
  branchId: string;
  toBranchId: string | null;
  /** Where each product's incoming goods land: its gate, when they come into a warehouse. */
  landing: (productId: string) => string;
}

type PostedLine = Pick<
  typeof stockLines.$inferSelect,
  'id' | 'productId' | 'quantity' | 'unitCost' | 'lotNumber' | 'expiresAt'
>;

type Move = Pick<
  typeof stockMoves.$inferSelect,
  'productId' | 'branchId' | 'quantity' | 'unitCost' | 'lotNumber' | 'expiresAt'
>;

export interface Plan {
  moves: Move[];
  counted: { lineId: string; systemQuantity: number }[];
  shortages: Shortage[];
}

export interface Stock {
  balances: Map<string, Balance>;
  lots: Map<string, Lot[]>;
}

const sum = (lots: Lot[]) => lots.reduce((total, lot) => total + lot.quantity, 0);

/**
 * The lots a line draws on: its own lot; every lot, the first to expire first, for a line with
 * none; or no lot for a count's line with none when the count lists the product's lots too, as
 * it counts the goods that carry no lot.
 */
const lotsOf = (line: PostedLine, stock: Stock, apart: boolean) => {
  const lots = stock.lots.get(line.productId) ?? [];

  if (line.lotNumber !== null) return lots.filter((lot) => lot.lotNumber === line.lotNumber);

  return apart ? [] : lots;
};

const availableOf = (line: PostedLine, stock: Stock, apart: boolean) => {
  if (line.lotNumber !== null) return sum(lotsOf(line, stock, apart));

  const quantity = stock.balances.get(line.productId)?.quantity ?? 0;

  return apart ? quantity - sum(stock.lots.get(line.productId) ?? []) : quantity;
};

const changeOf = (kind: StockKind, line: PostedLine, available: number) => {
  if (kind === 'receipt' || kind === 'adjustment') return line.quantity;

  if (kind === 'count') return line.quantity - available;

  return -line.quantity;
};

const unitCostOf = (kind: StockKind, line: PostedLine, change: number, average: number) => {
  if (kind === 'receipt') return line.unitCost;

  if (change > 0 && line.unitCost > 0) return line.unitCost;

  return average;
};

const takeLots = (line: PostedLine, quantity: number, lots: Lot[]) => {
  const taken: { lotNumber: string | null; expiresAt: Date | null; quantity: number }[] = [];
  let left = quantity;

  for (const lot of lots) {
    const take = Math.min(lot.quantity, left);

    if (take <= 0) continue;

    lot.quantity -= take;
    left -= take;
    taken.push({ lotNumber: lot.lotNumber, expiresAt: lot.expiresAt, quantity: take });
  }

  if (left > 0)
    taken.push({
      lotNumber: line.lotNumber,
      expiresAt: line.lotNumber === null ? null : (lots[0]?.expiresAt ?? line.expiresAt),
      quantity: left,
    });

  return taken;
};

const keep = (stock: Stock, line: PostedLine, change: number, unitCost: number) => {
  const balance = stock.balances.get(line.productId) ?? { quantity: 0, value: 0 };

  stock.balances.set(line.productId, {
    quantity: balance.quantity + change,
    value: balance.value + change * unitCost,
  });

  if (change <= 0 || line.lotNumber === null) return;

  const lots = stock.lots.get(line.productId) ?? [];

  stock.lots.set(line.productId, [
    ...lots,
    { lotNumber: line.lotNumber, expiresAt: line.expiresAt, quantity: change },
  ]);
};

const movesOf = (line: PostedLine, change: number, unitCost: number, lots: Lot[]) => {
  const base = { productId: line.productId, unitCost };

  if (change > 0)
    return [{ ...base, quantity: change, lotNumber: line.lotNumber, expiresAt: line.expiresAt }];

  return takeLots(line, -change, lots).map((lot) => ({
    ...base,
    ...lot,
    quantity: -lot.quantity,
  }));
};

export const planPosting = (document: PostedDocument, lines: PostedLine[], stock: Stock): Plan => {
  const plan: Plan = { moves: [], counted: [], shortages: [] };

  for (const line of lines) {
    const apart =
      document.kind === 'count' &&
      lines.some((other) => other.productId === line.productId && other.lotNumber !== null);

    const available = availableOf(line, stock, apart);
    const change = changeOf(document.kind, line, available);
    const average = averageCost(stock.balances.get(line.productId));
    const unitCost = unitCostOf(document.kind, line, change, average);

    if (document.kind === 'count')
      plan.counted.push({ lineId: line.id, systemQuantity: available });

    if (change < 0 && available + change < 0)
      plan.shortages.push({ productId: line.productId, available, requested: -change });

    if (change === 0) continue;

    const moves = movesOf(line, change, unitCost, lotsOf(line, stock, apart));

    const branchId =
      document.kind === 'receipt' ? document.landing(line.productId) : document.branchId;

    plan.moves.push(...moves.map((move) => ({ ...move, branchId })));

    keep(stock, line, change, unitCost);

    if (document.toBranchId)
      plan.moves.push(
        ...moves.map((move) => ({
          ...move,
          branchId: document.landing(line.productId),
          quantity: -move.quantity,
        })),
      );
  }

  return plan;
};
