import { and, desc, inArray, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { ORDER_SHIPPED, orders } from '#/db/schema.ts';
import { lastDays, localDay, withinDays } from '#/days.ts';
import { inPlace } from '#/modules/places/leaves.ts';

export const paidWithin = (zone: string, days: number, branchId?: string) =>
  and(
    inArray(orders.status, [...ORDER_SHIPPED]),
    inPlace(orders.branchId, branchId),
    withinDays(orders.paidAt, zone, days),
  );

export const dailySales = async (tx: Tx, zone: string, days: number, branchId?: string) => {
  const rows = await tx
    .select({
      day: localDay(orders.paidAt, zone),
      amount: sql`sum(${orders.total})`.mapWith(Number),
      orders: sql`count(*)`.mapWith(Number),
    })
    .from(orders)
    .where(paidWithin(zone, days, branchId))
    .groupBy(sql`1`);

  const byDay = new Map(rows.map((row) => [row.day, row]));

  return lastDays(zone, days).map((day) => byDay.get(day) ?? { day, amount: 0, orders: 0 });
};

export const salesByBranch = (tx: Tx, zone: string, days: number) => {
  const amount = sql`sum(${orders.total})`.mapWith(Number);

  return tx
    .select({ branchId: orders.branchId, amount, orders: sql`count(*)`.mapWith(Number) })
    .from(orders)
    .where(paidWithin(zone, days))
    .groupBy(orders.branchId)
    .orderBy(desc(amount));
};
