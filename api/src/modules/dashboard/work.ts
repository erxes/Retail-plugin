import { and, countDistinct, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import {
  b2bStores,
  ebarimtReceipts,
  orderLines,
  orders,
  returns,
  storeVisits,
} from '#/db/schema.ts';
import { inScope, type Scope } from '#/modules/places/scope.ts';
import { holding } from '#/modules/stock/reservations.ts';

const startOfToday = (zone: string) =>
  sql`date_trunc('day', now() at time zone ${zone}) at time zone ${zone}`;

/** What open orders hold at the scope's places: units, and how many orders. */
export const held = async (tx: Tx, scope: Scope) => {
  const [row] = await tx
    .select({
      quantity: sql`coalesce(sum(${orderLines.quantity}), 0)`.mapWith(Number),
      orders: countDistinct(orders.id),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(and(holding, inScope(scope, orders.branchId)));

  return row ?? { quantity: 0, orders: 0 };
};

export const visitsToday = async (tx: Tx, zone: string) => {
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
        sql`${storeVisits.plannedAt} >= ${startOfToday(zone)}`,
        lt(storeVisits.plannedAt, sql`${startOfToday(zone)} + interval '1 day'`),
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

export const openReturns = async (tx: Tx, scope: Scope) => {
  const [row] = await tx
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(returns)
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(
      and(inArray(returns.status, ['requested', 'approved']), inScope(scope, orders.branchId)),
    );

  return row?.count ?? 0;
};

/** Tax receipts of the last seven days that nobody got: PosAPI took none, or never answered. */
export const receiptsLeft = async (tx: Tx) => {
  const [row] = await tx
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(ebarimtReceipts)
    .where(
      and(
        inArray(ebarimtReceipts.status, ['failed', 'unanswered']),
        isNull(ebarimtReceipts.inactiveAt),
        sql`${ebarimtReceipts.createdAt} >= now() - interval '7 days'`,
      ),
    );

  return row?.count ?? 0;
};
