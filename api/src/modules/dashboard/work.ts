import { and, countDistinct, eq, lt, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import {
  b2bStores,
  purchaseOrderLines,
  purchaseOrders,
  stockReservations,
  storeVisits,
} from '#/db/schema.ts';
import { inBranch } from './stock.ts';

const awaitedValue = sql`(select coalesce(sum((line.quantity - line.received_quantity) * line.unit_cost), 0) from ${purchaseOrderLines} line where line.order_id = ${purchaseOrders}.id)`;

const overdue = sql`${purchaseOrders.expectedAt} < date_trunc('day', now())`;

export const purchases = async (tx: Tx, branchId?: string) => {
  const where = inBranch(purchaseOrders.branchId, branchId);

  const [counts] = await tx
    .select({
      drafts: sql`count(*) filter (where ${purchaseOrders.status} = 'draft')`.mapWith(Number),
      awaited: sql`count(*) filter (where ${purchaseOrders.status} = 'ordered')`.mapWith(Number),
      overdue:
        sql`count(*) filter (where ${purchaseOrders.status} = 'ordered' and ${overdue})`.mapWith(
          Number,
        ),
      value:
        sql`coalesce(sum(${awaitedValue}) filter (where ${purchaseOrders.status} = 'ordered'), 0)`.mapWith(
          Number,
        ),
    })
    .from(purchaseOrders)
    .where(where);

  const orders = await tx
    .select({
      id: purchaseOrders.id,
      number: purchaseOrders.number,
      supplierId: purchaseOrders.supplierId,
      branchId: purchaseOrders.branchId,
      expectedAt: purchaseOrders.expectedAt,
      value: awaitedValue.mapWith(Number),
    })
    .from(purchaseOrders)
    .where(and(where, eq(purchaseOrders.status, 'ordered')))
    .orderBy(sql`${purchaseOrders.expectedAt} asc nulls last`)
    .limit(6);

  return { ...(counts ?? { drafts: 0, awaited: 0, overdue: 0, value: 0 }), orders };
};

export const held = async (tx: Tx, branchId?: string) => {
  const [row] = await tx
    .select({
      quantity: sql`coalesce(sum(${stockReservations.quantity}), 0)`.mapWith(Number),
      orders: countDistinct(stockReservations.referenceId),
    })
    .from(stockReservations)
    .where(inBranch(stockReservations.branchId, branchId));

  return row ?? { quantity: 0, orders: 0 };
};

export const visitsToday = async (tx: Tx) => {
  const [row] = await tx
    .select({
      planned: sql`count(*) filter (where ${storeVisits.status} = 'planned')`.mapWith(Number),
      inProgress: sql`count(*) filter (where ${storeVisits.status} = 'in_progress')`.mapWith(
        Number,
      ),
      done: sql`count(*) filter (where ${storeVisits.status} = 'done')`.mapWith(Number),
    })
    .from(storeVisits)
    .where(
      and(
        sql`${storeVisits.plannedAt} >= date_trunc('day', now())`,
        lt(storeVisits.plannedAt, sql`date_trunc('day', now()) + interval '1 day'`),
      ),
    );

  return row ?? { planned: 0, inProgress: 0, done: 0 };
};

export const pendingStores = async (tx: Tx) => {
  const [row] = await tx
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(b2bStores)
    .where(eq(b2bStores.status, 'pending'));

  return row?.count ?? 0;
};
