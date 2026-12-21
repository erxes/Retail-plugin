import type { PlaceInventory } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { core } from '#/core.ts';

/** Products a stock read asks core for at once. */
const READ_MAX = 100;

const chunksOf = (ids: string[]) =>
  Array.from({ length: Math.ceil(ids.length / READ_MAX) }, (_, index) =>
    ids.slice(index * READ_MAX, (index + 1) * READ_MAX),
  );

/** What a place has of a product for sale: on hand less others' holds and expired or held lots. */
export const freeOf = (row: Pick<PlaceInventory, 'remainder' | 'soonOut' | 'expired' | 'held'>) =>
  (row.remainder ?? 0) - (row.soonOut ?? 0) - row.expired - row.held;

/** Core's stock rows of these products in every place that has any. */
export const stockRows = async (orgId: string, productIds: Iterable<string>) => {
  const pages = await Promise.all(
    chunksOf([...new Set(productIds)]).map((chunk) =>
      core
        .forOrg(orgId)
        .productInventories.list({ productIds: chunk.join(',') })
        .catch(passCoreError('stock')),
    ),
  );

  return pages.flatMap((page) => page.data);
};

export interface PlaceStock {
  onHand: number;
  free: number;
}

const NONE: PlaceStock = { onHand: 0, free: 0 };

/** Each product's stock over some branches: on hand, and free for a sale. */
export const stockIn = async (orgId: string, branchIds: string[], productIds: string[]) => {
  const within = new Set(branchIds);
  const sums = new Map<string, PlaceStock>();

  for (const row of await stockRows(orgId, productIds)) {
    if (!row.branchId || !within.has(row.branchId)) continue;

    const sum = sums.get(row.productId) ?? NONE;

    sums.set(row.productId, {
      onHand: sum.onHand + (row.remainder ?? 0),
      free: sum.free + freeOf(row),
    });
  }

  return (productId: string) => sums.get(productId) ?? NONE;
};

/** What each lot of these products holds at a branch now, the first to expire first. */
export const lotsAt = async (orgId: string, branchId: string, productIds: string[]) => {
  const pages = await Promise.all(
    chunksOf([...new Set(productIds)]).map((chunk) =>
      core
        .forOrg(orgId)
        .stockMoves.balances({ productIds: chunk.join(','), branchId })
        .catch(passCoreError('stock')),
    ),
  );

  return pages.flatMap((page) => page.data);
};

/**
 * Each product's stock over some branches as of a moment, or now: what core's moves sum to by
 * then, every plugin's.
 */
export const stockAsOf = async (
  orgId: string,
  productIds: string[],
  branchIds: string[] | undefined,
  asOf?: Date,
) => {
  const within = branchIds ? new Set(branchIds) : undefined;

  const pages = await Promise.all(
    chunksOf([...new Set(productIds)]).map((chunk) =>
      core
        .forOrg(orgId)
        .stockMoves.totals({ productIds: chunk.join(','), asOf: asOf?.toISOString() })
        .catch(passCoreError('stock')),
    ),
  );

  const sums = new Map<string, number>();

  for (const row of pages.flatMap((page) => page.data))
    if (!within || (row.branchId !== null && within.has(row.branchId)))
      sums.set(row.productId, (sums.get(row.productId) ?? 0) + (row.count ?? 0));

  return (productId: string) => sums.get(productId) ?? 0;
};

/** What each lot of these products holds in every place now, the first to expire first. */
export const lotsOf = async (orgId: string, productIds: string[]) => {
  const pages = await Promise.all(
    chunksOf([...new Set(productIds)]).map((chunk) =>
      core
        .forOrg(orgId)
        .stockMoves.balances({ productIds: chunk.join(',') })
        .catch(passCoreError('stock')),
    ),
  );

  return pages.flatMap((page) => page.data);
};
