import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { orderLines, orders } from '#/db/schema.ts';
import { TimeZone } from '#/days.ts';
import { dailySales, paidWithin } from '#/modules/dashboard/sales.ts';
import { type Scope, scopeOf } from '#/modules/places/scope.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { coverage } from './stock.ts';

const DAYS = 28;

const ABC = [
  { abc: 'A', upTo: 0.8 },
  { abc: 'B', upTo: 0.95 },
  { abc: 'C', upTo: Number.POSITIVE_INFINITY },
] as const;

const TOP_PRODUCTS = 12;

const COVERED = 10;

const Analytics = z.object({
  days: z.array(z.object({ day: z.string(), amount: z.number(), orders: z.number() })),
  hours: z.array(
    z.object({ weekday: z.number(), hour: z.number(), amount: z.number(), orders: z.number() }),
  ),
  products: z.array(
    z.object({
      productId: z.string(),
      amount: z.number(),
      units: z.number(),
      abc: z.enum(['A', 'B', 'C']),
    }),
  ),
  classes: z.array(
    z.object({ abc: z.enum(['A', 'B', 'C']), products: z.number(), amount: z.number() }),
  ),
  coverage: z.array(
    z.object({
      branchId: z.string(),
      productId: z.string(),
      onHand: z.number(),
      perDay: z.number(),
      days: z.number(),
    }),
  ),
});

const local = (zone: string) => sql`(${orders.paidAt} at time zone ${zone})`;

const hourlySales = (tx: Tx, zone: string, scope: Scope) =>
  tx
    .select({
      weekday: sql`extract(isodow from ${local(zone)})::int - 1`.mapWith(Number),
      hour: sql`extract(hour from ${local(zone)})::int`.mapWith(Number),
      amount: sql`sum(${orders.total})`.mapWith(Number),
      orders: sql`count(*)`.mapWith(Number),
    })
    .from(orders)
    .where(paidWithin(zone, DAYS, scope))
    .groupBy(sql`1`, sql`2`);

const abcProducts = async (tx: Tx, zone: string, scope: Scope) => {
  const amount = sql`sum(${orderLines.amount})`.mapWith(Number);

  const rows = await tx
    .select({
      productId: orderLines.productId,
      amount,
      units: sql`sum(${orderLines.quantity})`.mapWith(Number),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(paidWithin(zone, DAYS, scope))
    .groupBy(orderLines.productId)
    .orderBy(desc(amount));

  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  let before = 0;

  const classed = rows.map((row) => {
    const share = total > 0 ? before / total : 0;

    before += row.amount;

    return { ...row, abc: ABC.find((step) => share < step.upTo)?.abc ?? 'C' };
  });

  return {
    products: classed.slice(0, TOP_PRODUCTS),
    classes: ABC.map(({ abc }) => {
      const members = classed.filter((row) => row.abc === abc);

      return {
        abc,
        products: members.length,
        amount: members.reduce((sum, row) => sum + row.amount, 0),
      };
    }),
  };
};

const analytics = reads(PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary: 'Sales by day, hour and product for the last 28 days, and how long stock lasts',
  })
  .input(z.object({ branchId: z.string().optional(), timeZone: TimeZone.default('UTC') }))
  .output(Analytics)
  .handler(async ({ input: { branchId, timeZone }, context: { tx, member } }) => {
    const scope = await scopeOf(member, branchId);

    return {
      days: await dailySales(tx, timeZone, DAYS, scope),
      hours: await hourlySales(tx, timeZone, scope),
      ...(await abcProducts(tx, timeZone, scope)),
      coverage: member.can(PERMISSIONS.stockView)
        ? (await coverage(tx, member.orgId, timeZone, scope)).slice(0, COVERED)
        : [],
    };
  });

export const analyticsProcedures = { analytics };
