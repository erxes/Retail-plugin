import { and, type Column, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { places, productPlaces } from '#/db/schema.ts';

/**
 * Where each product's stock lives under a place: its gate when the place is a warehouse that
 * placed it, else the place itself (a store, a gate, or a warehouse's unplaced goods).
 */
export const leavesOf = async (tx: Tx, branchId: string, productIds: string[]) => {
  const placed = productIds.length
    ? await tx
        .select({ productId: productPlaces.productId, gateBranchId: productPlaces.gateBranchId })
        .from(productPlaces)
        .where(
          and(
            eq(productPlaces.warehouseBranchId, branchId),
            inArray(productPlaces.productId, [...new Set(productIds)]),
          ),
        )
    : [];

  const gates = new Map(placed.map((row) => [row.productId, row.gateBranchId]));

  return (productId: string) => gates.get(productId) ?? branchId;
};

/** A place and its gates: a warehouse's stock is its own branch's plus its gates'. */
export const withinPlace = (column: SQLWrapper, branchId: SQLWrapper | string) =>
  sql`(${column} = ${branchId} or ${column} in (select ${places.branchId} from ${places} where ${places.parentBranchId} = ${branchId}))`;

/** `withinPlace`, or no condition when no place is named. */
export const inPlace = (column: Column, branchId?: string) =>
  branchId ? withinPlace(column, branchId) : undefined;

/** A place's branch and its gates' branches: where its stock lives. */
export const branchesWithin = async (tx: Tx, branchId: string) => [
  branchId,
  ...(
    await tx
      .select({ branchId: places.branchId })
      .from(places)
      .where(eq(places.parentBranchId, branchId))
  ).map((gate) => gate.branchId),
];
