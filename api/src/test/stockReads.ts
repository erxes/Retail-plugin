import type { Catalog } from './catalog.ts';
import { balanceOf, type Move, type Place, replace, type Stock } from './stock.ts';

// Core's stock reads for tests: places' balances, lots, moves and their sums, from the moves
// the fake keeps.

const idsOf = (url: URL, key: string) =>
  (url.searchParams.get(key) ?? '').split(',').filter(Boolean);

const allMoves = (stock: Stock) => [...stock.docs.values()].flatMap((doc) => doc.moves);

const placesOf = (moves: Move[]) => [
  ...new Map(
    moves.map((move) => [
      `${move.productId}/${move.branchId ?? ''}/${move.departmentId ?? ''}`,
      move,
    ]),
  ).values(),
];

/** A value a query asks for: left out is any, `_` is none. */
const matches = (asked: string | null, value: string | null) =>
  !asked || (asked === '_' ? value === null : value === asked);

/** A query's place: a branch or department left out is any, `_` is none. */
const branchIs = (url: URL) => {
  const branchId = url.searchParams.get('branchId');
  const departmentId = url.searchParams.get('departmentId');

  return (move: Place) =>
    matches(branchId, move.branchId) && matches(departmentId, move.departmentId);
};

const placeKey = (move: { productId: string } & Place) =>
  `${move.productId}/${move.branchId ?? ''}/${move.departmentId ?? ''}`;

const inventories = (stock: Stock, url: URL) => {
  const ids = new Set(idsOf(url, 'productIds'));
  const moves = allMoves(stock).filter((move) => ids.has(move.productId) && branchIs(url)(move));

  return Response.json({
    data: placesOf(moves).map((place) => ({
      productId: place.productId,
      branchId: place.branchId,
      departmentId: place.departmentId,
      ...balanceOf(stock, moves, place.productId, place),
      updatedAt: new Date().toISOString(),
    })),
  });
};

const shownMove = (stock: Stock, move: Move) => {
  const lot = move.lotId ? stock.lots.get(move.lotId) : undefined;

  return { ...move, lotNumber: lot?.number ?? null, expiresOn: lot?.expiresOn ?? null };
};

const list = (stock: Stock, url: URL) => {
  const get = (key: string) => url.searchParams.get(key);
  const limit = Number(get('limit') ?? 30);
  const cursor = get('cursor');

  const found = allMoves(stock)
    .filter(
      (move) =>
        (!get('productId') || move.productId === get('productId')) &&
        (!get('docType') || move.docType === get('docType')) &&
        (!get('docId') || move.docId === get('docId')) &&
        (!get('source') || move.source === get('source')) &&
        branchIs(url)(move),
    )
    .toSorted((one, other) => other.date.localeCompare(one.date) || other.id.localeCompare(one.id));

  const start = cursor ? found.findIndex((move) => move.id === cursor) + 1 : 0;
  const page = found.slice(start, start + limit);

  return Response.json({
    data: page.map((move) => shownMove(stock, move)),
    pageInfo: {
      hasNextPage: start + limit < found.length,
      hasPreviousPage: start > 0,
      startCursor: page[0]?.id ?? null,
      endCursor: page.at(-1)?.id ?? null,
    },
  });
};

const balances = (stock: Stock, url: URL) => {
  const ids = new Set(idsOf(url, 'productIds'));

  const moves = allMoves(stock).filter(
    (move) => (ids.size === 0 || ids.has(move.productId)) && branchIs(url)(move),
  );

  const byLot = Map.groupBy(moves, (move) => `${placeKey(move)}/${move.lotId ?? ''}`);

  return Response.json({
    data: [...byLot.values()]
      .flatMap((same) => {
        const [first] = same;
        const count = same.reduce((sum, move) => sum + move.count, 0);
        const lot = first?.lotId ? stock.lots.get(first.lotId) : undefined;

        return first && count !== 0
          ? [
              {
                productId: first.productId,
                branchId: first.branchId,
                departmentId: first.departmentId,
                lotId: first.lotId,
                lotNumber: lot?.number ?? null,
                expiresOn: lot?.expiresOn ?? null,
                heldAt: lot?.heldAt ?? null,
                count,
              },
            ]
          : [];
      })
      .toSorted((one, other) => (one.expiresOn ?? '9999').localeCompare(other.expiresOn ?? '9999')),
  });
};

const totals = (stock: Stock, url: URL) => {
  const ids = new Set(idsOf(url, 'productIds'));
  const asOf = url.searchParams.get('asOf');

  const moves = allMoves(stock).filter(
    (move) =>
      ids.has(move.productId) &&
      branchIs(url)(move) &&
      (!asOf || Date.parse(move.date) <= Date.parse(asOf)),
  );

  return Response.json({
    data: placesOf(moves).map((place) => {
      const here = moves.filter((move) => placeKey(move) === placeKey(place));

      return {
        productId: place.productId,
        branchId: place.branchId,
        departmentId: place.departmentId,
        count: here.reduce((sum, move) => sum + move.count, 0),
        soonIn: here.reduce((sum, move) => sum + move.soonIn, 0),
        soonOut: here.reduce((sum, move) => sum + move.soonOut, 0),
      };
    }),
  });
};

/** Core's answer to a stock request, or undefined for another path. */
export const answerStock = (stock: Stock, catalog: Catalog, request: Request) => {
  const url = new URL(request.url);

  switch (url.pathname) {
    case '/core/v1/stock-moves/replace':
      return replace(stock, catalog, request);
    case '/core/v1/stock-moves':
      return list(stock, url);
    case '/core/v1/stock-moves/balances':
      return balances(stock, url);
    case '/core/v1/stock-moves/totals':
      return totals(stock, url);
    case '/core/v1/product-inventories':
      return inventories(stock, url);
    default:
      return undefined;
  }
};
