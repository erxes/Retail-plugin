import { and, asc, desc, eq, gt, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { creditMoves, orders } from '#/db/schema.ts';
import { dayIn, LOCAL_ZONE } from '#/days.ts';
import { standingOf } from '#/modules/credit/ledger.ts';
import { customer, StoreId, storeOf } from './base.ts';

const INVOICE_STATUSES = ['open', 'overdue', 'paid'] as const;

const Invoice = z.object({
  orderId: z.string(),
  number: z.string(),
  chargedAt: z.date(),
  amount: z.number(),
  dueAt: z.date().nullable(),
  paidAmount: z.number(),
  status: z.enum(INVOICE_STATUSES),
});

const Account = z.object({
  creditLimit: z.number(),
  creditDays: z.number(),
  balance: z.number(),
  overdue: z.number(),
  available: z.number(),
  nextDueAt: z.date().nullable(),
  nextDueAmount: z.number().nullable(),
});

/**
 * A company's charges with what is paid of each: what it paid back or was refunded pays its
 * debts the first due first, as its overdue debt counts them.
 */
const invoicesOf = (tx: Tx, companyId: string, at: Date) => {
  const dueOrder = sql`coalesce(${creditMoves.dueAt}, ${creditMoves.occurredAt}), ${creditMoves.occurredAt}, ${creditMoves.id}`;

  const debts = tx.$with('retail_shop_debts').as(
    tx
      .select({
        orderId: creditMoves.orderId,
        reason: creditMoves.reason,
        amount: creditMoves.amount,
        dueAt: creditMoves.dueAt,
        occurredAt: creditMoves.occurredAt,
        before:
          sql<number>`coalesce(sum(${creditMoves.amount}) over (order by ${dueOrder} rows between unbounded preceding and 1 preceding), 0)`.as(
            'before',
          ),
      })
      .from(creditMoves)
      .where(and(eq(creditMoves.companyId, companyId), gt(creditMoves.amount, 0))),
  );

  const credits = sql`(select coalesce(-sum(${creditMoves.amount}), 0) from ${creditMoves} where ${creditMoves.companyId} = ${companyId} and ${creditMoves.amount} < 0)`;
  const paid = sql<number>`greatest(0, least(${debts.amount}, ${credits} - ${debts.before}))`;
  const due = sql`coalesce(${debts.dueAt}, ${debts.occurredAt})`;

  const rows = (where?: SQL) =>
    tx
      .with(debts)
      .select({
        orderId: sql<string>`${debts.orderId}`,
        number: orders.number,
        chargedAt: debts.occurredAt,
        amount: sql<number>`${debts.amount}`.mapWith(Number),
        dueAt: debts.dueAt,
        paidAmount: paid.mapWith(Number),
        status: sql<(typeof INVOICE_STATUSES)[number]>`case
          when ${paid} >= ${debts.amount} then 'paid'
          when ${due} <= ${at} then 'overdue'
          else 'open' end`,
      })
      .from(debts)
      .innerJoin(orders, eq(orders.id, debts.orderId))
      .where(and(eq(debts.reason, 'charge'), where));

  return {
    rows,
    open: and(sql`${paid} < ${debts.amount}`, sql`${due} > ${at}`),
    newest: [desc(debts.occurredAt), desc(debts.orderId)],
    soonest: [asc(due), asc(debts.occurredAt)],
  };
};

const account = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/account',
    summary:
      'The store’s credit: its limit and days, what it owes, what of it is overdue, what it may still buy on credit, and its next payment: what falls due on the next due day',
  })
  .input(StoreId)
  .output(Account)
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);
      const now = new Date();
      const { balance, overdue } = await standingOf(tx, store.companyId, now);
      const invoices = invoicesOf(tx, store.companyId, now);

      const open = await invoices.rows(invoices.open).orderBy(...invoices.soonest);
      const nextDueAt = open[0]?.dueAt ?? null;
      const nextDay = nextDueAt && dayIn(nextDueAt, LOCAL_ZONE);

      const dueThatDay = open.filter(
        (row) => row.dueAt && dayIn(row.dueAt, LOCAL_ZONE) === nextDay,
      );

      return {
        creditLimit: store.creditLimit,
        creditDays: store.creditDays,
        balance,
        overdue,
        available: store.creditLimit - balance,
        nextDueAt,
        nextDueAmount: nextDueAt
          ? dueThatDay.reduce((sum, row) => sum + row.amount - row.paidAmount, 0)
          : null,
      };
    }),
  );

const invoices = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/invoices',
    summary:
      'The store’s invoices, the newest first: each shipped order’s charge, when it falls due and what of it is paid, the oldest paid first',
  })
  .input(
    StoreId.extend({
      cursor: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  )
  .output(z.object({ items: z.array(Invoice), nextCursor: z.number().nullable() }))
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);
      const charges = invoicesOf(tx, store.companyId, new Date());

      const rows = await charges
        .rows()
        .orderBy(...charges.newest)
        .limit(input.limit + 1)
        .offset(input.cursor);

      return {
        items: rows.slice(0, input.limit),
        nextCursor: rows.length > input.limit ? input.cursor + input.limit : null,
      };
    }),
  );

export const accountRoutes = { account, invoices };
