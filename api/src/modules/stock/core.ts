import type { PlaceInventory } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { core } from '#/core.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { inChunks } from '#/paging.ts';

/** Where stock is in core: a branch and a department, either none. */
export interface Spot {
  branchId: string | null;
  departmentId: string | null;
}

/** A spot as one key: two rows of the same branch and department are one place's. */
export const spotKey = ({ branchId, departmentId }: Spot) =>
  `${branchId ?? ''}/${departmentId ?? ''}`;

/** A spot as a query names it: `_` is none. */
export const spotQuery = ({ branchId, departmentId }: Spot) => ({
  branchId: branchId ?? '_',
  departmentId: departmentId ?? '_',
});

const asSpot = (row: { branchId?: string | null; departmentId?: string | null }): Spot => ({
  branchId: row.branchId ?? null,
  departmentId: row.departmentId ?? null,
});

/** Whether core's row is at one of the spots. */
export const atSpots = (spots: Spot[]) => {
  const keys = new Set(spots.map(spotKey));

  return (row: { branchId?: string | null; departmentId?: string | null }) =>
    keys.has(spotKey(asSpot(row)));
};

/** What a place has of a product for sale: on hand less others' holds and expired or held lots. */
export const freeOf = (row: Pick<PlaceInventory, 'remainder' | 'soonOut' | 'expired' | 'held'>) =>
  (row.remainder ?? 0) - (row.soonOut ?? 0) - row.expired - row.held;

/** Core's stock rows of these products in every place that has any. */
export const stockRows = (orgId: string, productIds: Iterable<string>) =>
  inChunks(productIds, (chunk) =>
    core
      .forOrg(orgId)
      .productInventories.list({ productIds: chunk.join(',') })
      .then((page) => page.data, passCoreError('stock')),
  );

export interface PlaceStock {
  onHand: number;
  free: number;
  /** On its way in: a transfer on the road, goods a driver brings back. */
  coming: number;
}

const NONE: PlaceStock = { onHand: 0, free: 0, coming: 0 };

/** Each product's stock over some places: on hand, free for a sale, and on its way in. */
export const stockIn = async (orgId: string, spots: Spot[], productIds: string[]) => {
  const inside = atSpots(spots);
  const sums = new Map<string, PlaceStock>();

  for (const row of await stockRows(orgId, productIds)) {
    if (!inside(row)) continue;

    const sum = sums.get(row.productId) ?? NONE;

    sums.set(row.productId, {
      onHand: sum.onHand + (row.remainder ?? 0),
      free: sum.free + freeOf(row),
      coming: sum.coming + (row.soonIn ?? 0),
    });
  }

  return (productId: string) => sums.get(productId) ?? NONE;
};

/** What each lot of these products holds at a place now, the first to expire first. */
export const lotsAt = (orgId: string, spot: Spot, productIds: Iterable<string>) =>
  inChunks(productIds, (chunk) =>
    core
      .forOrg(orgId)
      .stockMoves.balances({ productIds: chunk.join(','), ...spotQuery(spot) })
      .then((page) => page.data, passCoreError('stock')),
  );

/**
 * Everything on hand at some places now, lot by lot: one call to core a place, whatever the
 * catalog's size. Core refuses past 10,000 lots at one place; its goods are asked for by product
 * then.
 */
export const lotsIn = async (orgId: string, spots: Spot[]) =>
  (
    await Promise.all(
      spots.map((spot) =>
        core
          .forOrg(orgId)
          .stockMoves.balances(spotQuery(spot))
          .then(
            (page) => page.data,
            async (error: unknown) =>
              error instanceof ORPCError && error.code === 'LIMIT_EXCEEDED'
                ? lotsAt(
                    orgId,
                    spot,
                    (await listProducts(orgId)).map((product) => product.id),
                  )
                : passCoreError('stock')(error),
          ),
      ),
    )
  ).flat();

/**
 * Each product's stock over some places as of a moment, or now: what core's moves sum to by
 * then, every plugin's. No places is every place.
 */
export const stockAsOf = async (
  orgId: string,
  productIds: Iterable<string>,
  spots: Spot[] | undefined,
  asOf?: Date,
) => {
  const inside = spots ? atSpots(spots) : () => true;

  const rows = await inChunks(productIds, (chunk) =>
    core
      .forOrg(orgId)
      .stockMoves.totals({ productIds: chunk.join(','), asOf: asOf?.toISOString() })
      .then((page) => page.data, passCoreError('stock')),
  );

  const sums = new Map<string, number>();

  for (const row of rows)
    if (row.branchId !== null && inside(row))
      sums.set(row.productId, (sums.get(row.productId) ?? 0) + (row.count ?? 0));

  return (productId: string) => sums.get(productId) ?? 0;
};
