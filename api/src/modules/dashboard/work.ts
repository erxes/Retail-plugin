import { and, countDistinct, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { b2bStores, orders, returns, stockReservations, storeVisits } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';

const startOfToday = (zone: string) =>
  sql`date_trunc('day', now() at time zone ${zone}) at time zone ${zone}`;

export const held = async (tx: Tx, branchId?: string) => {
  const [row] = await tx
    .select({
      quantity: sql`coalesce(sum(${stockReservations.quantity}), 0)`.mapWith(Number),
      orders: countDistinct(stockReservations.referenceId),
    })
    .from(stockReservations)
    .where(inPlace(stockReservations.branchId, branchId));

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

export const openReturns = async (tx: Tx, branchId?: string) => {
  const [row] = await tx
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(returns)
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(
      and(inArray(returns.status, ['requested', 'approved']), inPlace(orders.branchId, branchId)),
    );

  return row?.count ?? 0;
};
