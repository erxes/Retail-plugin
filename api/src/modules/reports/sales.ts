import { ORPCError } from '@orpc/server';
import { type AnyColumn, and, count, desc, eq, gte, inArray, lt, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { addDays, localDay, startOfDay, TimeZone } from '#/days.ts';
import { ORDER_SHIPPED, orderLines, orders, returnLines, returns } from '#/db/schema.ts';
import { inScope, type Scope, scopeOf } from '#/modules/places/scope.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const sumOf = (value: AnyColumn | SQL) => sql`coalesce(sum(${value}), 0)`.mapWith(Number);

const returnedOf = (value: AnyColumn, link: SQL) =>
  sql`coalesce((select sum(${value}) from ${returnLines} inner join ${returns} on ${returns.id} = ${returnLines.returnId} where ${returns.status} = 'received' and ${link}), 0)`;

const ofOrder = sql`${returns.orderId} = ${orders.id}`;

const toCredit = returnedOf(
  returnLines.amount,
  sql`${ofOrder} and ${returns.refundMethod} = 'credit'`,
);

/**
 * What an order leaves on the shop's credit. It is charged whole when it ships, so what the shop
 * paid on delivery and what came back come off: a sale's amounts add up to its total.
 */
const leftOnCredit = sql`greatest(0, least(${orders.creditAmount}, ${orders.total} - ${orders.cashAmount} - ${orders.cardAmount} - ${orders.mobileAmount} - ${orders.voucherAmount}) - ${toCredit})`;

const amounts = {
  count: count(),
  refunded: sumOf(returnedOf(returnLines.amount, ofOrder)),
  total: sumOf(orders.total),
  vat: sumOf(orders.vat),
  cashAmount: sumOf(orders.cashAmount),
  cardAmount: sumOf(orders.cardAmount),
  mobileAmount: sumOf(orders.mobileAmount),
  creditAmount: sumOf(leftOnCredit),
  voucherAmount: sumOf(orders.voucherAmount),
  discount: sumOf(sql`${orders.couponDiscount} + ${orders.pointsDiscount}`),
};

const Amounts = z.object({
  count: z.number(),
  refunded: z.number(),
  total: z.number(),
  vat: z.number(),
  cashAmount: z.number(),
  cardAmount: z.number(),
  mobileAmount: z.number(),
  /** Still on the shops' credit when the goods were handed over. */
  creditAmount: z.number(),
  voucherAmount: z.number(),
  discount: z.number(),
});

const SalesReport = z.object({
  totals: Amounts,
  days: z.array(Amounts.extend({ day: z.string() })),
  branches: z.array(Amounts.extend({ branchId: z.string() })),
  cashiers: z.array(Amounts.extend({ createdBy: z.string() })),
  products: z.array(z.object({ productId: z.string(), quantity: z.number(), amount: z.number() })),
});

const Day = z.iso.date();

const paidIn = (from: string, to: string, zone: string, scope: Scope) =>
  and(
    inArray(orders.status, [...ORDER_SHIPPED]),
    gte(orders.paidAt, startOfDay(from, zone)),
    lt(orders.paidAt, startOfDay(addDays(to, 1), zone)),
    inScope(scope, orders.branchId),
  );

const productsSold = (tx: Tx, where: SQL | undefined) => {
  const onLine = sql`${returnLines.orderLineId} = ${orderLines.id}`;
  const amount = sumOf(sql`${orderLines.amount} - ${returnedOf(returnLines.amount, onLine)}`);

  return tx
    .select({
      productId: orderLines.productId,
      quantity: sumOf(sql`${orderLines.quantity} - ${returnedOf(returnLines.quantity, onLine)}`),
      amount,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(where)
    .groupBy(orderLines.productId)
    .orderBy(desc(amount), orderLines.productId);
};

const sales = reads(PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary:
      'Sales billed in a period (shipped, or paid at the till): totals, VAT, payments and discounts, by day, branch, seller and product',
  })
  .input(
    z.object({
      from: Day,
      to: Day,
      branchId: z.string().optional(),
      timeZone: TimeZone.default('UTC'),
    }),
  )
  .output(SalesReport)
  .handler(async ({ input: { from, to, branchId, timeZone }, context: { tx, member } }) => {
    if (from > to) {
      throw new ORPCError('BAD_REQUEST', { message: 'The period starts after it ends' });
    }

    const where = paidIn(from, to, timeZone, await scopeOf(member, branchId));
    const day = localDay(orders.paidAt, timeZone);
    const [totals] = await tx.select(amounts).from(orders).where(where);

    if (!totals) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return {
      totals,
      days: await tx
        .select({ day, ...amounts })
        .from(orders)
        .where(where)
        .groupBy(sql`1`)
        .orderBy(sql`1`),
      branches: await tx
        .select({ branchId: orders.branchId, ...amounts })
        .from(orders)
        .where(where)
        .groupBy(orders.branchId)
        .orderBy(desc(amounts.total), orders.branchId),
      cashiers: await tx
        .select({ createdBy: orders.createdBy, ...amounts })
        .from(orders)
        .where(where)
        .groupBy(orders.createdBy)
        .orderBy(desc(amounts.total), orders.createdBy),
      products: await productsSold(tx, where),
    };
  });

export const salesReportProcedures = { sales };
