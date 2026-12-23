import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { orderLines, orders, returnLines, returns } from '#/db/schema.ts';
import { atSpots, lotsIn, type Spot, spotKey } from './core.ts';
import { holding } from './reservations.ts';

/** A product at a place. */
export interface At extends Spot {
  productId: string;
}

export const atKey = (at: At) => `${spotKey(at)}/${at.productId}`;

const branchesOf = (spots: Spot[]) =>
  spots.flatMap((spot) => (spot.branchId === null ? [] : [spot.branchId]));

const fromOrder = {
  productId: orderLines.productId,
  branchId: orders.branchId,
  departmentId: orders.departmentId,
};

/** What drafts and accepted orders hold at the places. */
const heldAt = (tx: Tx, spots: Spot[]): Promise<At[]> =>
  tx
    .selectDistinct(fromOrder)
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(and(holding, inArray(orders.branchId, branchesOf(spots))));

/** What is on its way to the places: a transfer on the road, goods a driver brings back. */
const comingTo = async (tx: Tx, spots: Spot[]): Promise<At[]> => {
  const branchIds = branchesOf(spots);

  const onTheRoad = await tx
    .selectDistinct({
      productId: orderLines.productId,
      branchId: orders.toBranchId,
      departmentId: orders.toDepartmentId,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        eq(orders.kind, 'transfer'),
        eq(orders.status, 'shipped'),
        inArray(orders.toBranchId, branchIds),
      ),
    );

  const ridingBack = await tx
    .selectDistinct({ ...fromOrder, productId: returnLines.productId })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(
      and(
        eq(returns.status, 'received'),
        isNull(returns.checkedAt),
        eq(returnLines.restock, true),
        inArray(orders.branchId, branchIds),
      ),
    );

  return [...onTheRoad, ...ridingBack].filter(atSpots(spots));
};

/**
 * The goods some places have something to say of, each once: on hand, held by an open order, or on
 * their way there. A place's own goods, however many products the catalog has.
 */
export const presentAt = async (tx: Tx, orgId: string, spots: Spot[]) => {
  const found = [
    ...(await lotsIn(orgId, spots)),
    ...(await comingTo(tx, spots)),
    ...(await heldAt(tx, spots)).filter(atSpots(spots)),
  ];

  return [
    ...new Map(
      found.map(({ productId, branchId, departmentId }): [string, At] => {
        const at = { productId, branchId, departmentId };

        return [atKey(at), at];
      }),
    ).values(),
  ];
};

/** The products a place can sell now or soon, by id: on hand there, or on their way in. */
export const stockedAt = async (tx: Tx, orgId: string, spot: Spot) => {
  const units = new Map<string, number>();

  for (const lot of await lotsIn(orgId, [spot]))
    units.set(lot.productId, (units.get(lot.productId) ?? 0) + lot.count);

  return new Set([
    ...[...units].filter(([, count]) => count > 0).map(([productId]) => productId),
    ...(await comingTo(tx, [spot])).map((at) => at.productId),
  ]);
};
