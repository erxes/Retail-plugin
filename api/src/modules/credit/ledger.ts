import { ORPCError } from '@orpc/server';
import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { addDays, dayIn, LOCAL_ZONE, startOfDay } from '#/days.ts';
import {
  b2bStores,
  creditMoves,
  ORDER_SHIPPED,
  orderPayments,
  orders,
  type PAYMENTS,
  type REPAYMENT_METHODS,
} from '#/db/schema.ts';
import { settingsOf } from '#/modules/b2b/settings.ts';

const DAY_MS = 86_400_000;

const refused = (message: string) => new ORPCError('CREDIT_REFUSED', { status: 400, message });

export const lockCredit = (tx: Tx, companyId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`retail_credit:${companyId}`}))`);

export const standingExprs = (at: Date) => ({
  balance: sql<number>`coalesce(sum(${creditMoves.amount}), 0)`.mapWith(Number),
  overdue: sql<number>`greatest(0,
    coalesce(sum(${creditMoves.amount}) filter (
      where ${creditMoves.amount} > 0 and coalesce(${creditMoves.dueAt}, ${creditMoves.occurredAt}) <= ${at}
    ), 0)
    + coalesce(sum(${creditMoves.amount}) filter (where ${creditMoves.amount} < 0), 0))`.mapWith(
    Number,
  ),
});

export const standingOf = async (tx: Tx, companyId: string, at = new Date()) => {
  const [row] = await tx
    .select(standingExprs(at))
    .from(creditMoves)
    .where(eq(creditMoves.companyId, companyId));

  return row ?? { balance: 0, overdue: 0 };
};

/** A transfer its driver wrote down and the account has not shown yet. */
export const isWaiting = and(
  eq(orderPayments.method, 'transfer'),
  eq(orderPayments.status, 'pending'),
);

/** What a company's transfers that wait to be matched come to. */
const waitingOf = async (tx: Tx, companyId: string) => {
  const [row] = await tx
    .select({ amount: sql`coalesce(sum(${orderPayments.amount}), 0)`.mapWith(Number) })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(and(isWaiting, eq(orders.companyId, companyId)));

  return row?.amount ?? 0;
};

type Payment = (typeof PAYMENTS)[number];

const termsOf = async (tx: Tx, companyId: string, payment: Payment | null) => {
  const [store] = await tx
    .select({
      status: b2bStores.status,
      creditLimit: b2bStores.creditLimit,
      creditDays: b2bStores.creditDays,
    })
    .from(b2bStores)
    .where(eq(b2bStores.companyId, companyId));

  const noCredit = 'The company has no credit: approve it as a B2B store with a limit';

  if (store?.status !== 'active')
    throw refused(payment === 'cod' ? 'Cash on delivery is for an approved B2B store' : noCredit);

  if (payment !== 'cod' && store.creditLimit <= 0) throw refused(noCredit);

  return { limit: store.creditLimit, days: store.creditDays };
};

/**
 * Whether a company may owe `amount` more: an overdue one is refused while `blockOverdueCredit`
 * is on, and credit stays within the limit. Cash on delivery is credit due that day, outside
 * the limit.
 */
export const checkCredit = async (
  tx: Tx,
  {
    companyId,
    amount,
    payment,
    at,
  }: { companyId: string; amount: number; payment: Payment | null; at: Date },
) => {
  const terms = await termsOf(tx, companyId, payment);
  const standing = await standingOf(tx, companyId, at);

  if (standing.overdue > 0 && (await settingsOf(tx)).blockOverdueCredit)
    throw refused('The company has overdue debt: it buys for cash until it pays');

  if (payment !== 'cod' && standing.balance + amount > terms.limit)
    throw refused('The order goes over the company’s credit limit');

  return terms;
};

export type CreditOrder = Pick<
  typeof orders.$inferSelect,
  | 'id'
  | 'number'
  | 'status'
  | 'companyId'
  | 'creditAmount'
  | 'payment'
  | 'deliveryDate'
  | 'paidAt'
  | 'createdBy'
>;

const dueOf = (order: CreditOrder, paidAt: Date, days: number) =>
  order.payment === 'cod'
    ? startOfDay(addDays(order.deliveryDate ?? dayIn(paidAt, LOCAL_ZONE), 1), LOCAL_ZONE)
    : new Date(paidAt.getTime() + days * DAY_MS);

/** A shipped order charges its credit once; the charge goes when the order is undone. */
export const settleCredit = async (tx: Tx, orgId: string, order: CreditOrder) => {
  const wants = ORDER_SHIPPED.some((status) => status === order.status) && order.creditAmount > 0;

  if (!order.companyId) {
    if (wants) throw refused('Only a company buys on credit');

    return;
  }

  await lockCredit(tx, order.companyId);

  const charge = and(eq(creditMoves.orderId, order.id), eq(creditMoves.reason, 'charge'));
  const [charged] = await tx.select({ amount: creditMoves.amount }).from(creditMoves).where(charge);

  if (charged?.amount === order.creditAmount && wants) return;

  await tx.delete(creditMoves).where(charge);

  if (!wants) return;

  const paidAt = order.paidAt ?? new Date();

  const terms = await checkCredit(tx, {
    companyId: order.companyId,
    amount: order.creditAmount,
    payment: order.payment,
    at: paidAt,
  });

  await tx.insert(creditMoves).values({
    orgId,
    companyId: order.companyId,
    reason: 'charge',
    amount: order.creditAmount,
    orderId: order.id,
    dueAt: dueOf(order, paidAt, terms.days),
    note: order.number,
    occurredAt: paidAt,
    createdBy: order.createdBy,
  });
};

export interface Repayment {
  companyId: string;
  amount: number;
  method: (typeof REPAYMENT_METHODS)[number];
  occurredAt: Date;
  note: string;
  userId: string;
}

/**
 * Money a company pays back; it pays the oldest debt first and never more than it owes. A
 * transfer its driver wrote down already pays its part: it is matched, not taken a second time.
 */
export const takeRepayment = async (tx: Tx, orgId: string, { userId, ...repayment }: Repayment) => {
  await lockCredit(tx, repayment.companyId);

  const { balance } = await standingOf(tx, repayment.companyId);

  if (repayment.amount > balance) throw refused('The repayment is more than the company owes');

  const waiting = await waitingOf(tx, repayment.companyId);

  if (repayment.amount > balance - waiting)
    throw new ORPCError('TRANSFER_WAITING', {
      status: 409,
      message: 'A transfer of this company waits to be matched: match it, don’t take it again',
      data: { waiting },
    });

  const [created] = await tx
    .insert(creditMoves)
    .values({
      ...repayment,
      amount: -repayment.amount,
      orgId,
      reason: 'repayment',
      createdBy: userId,
    })
    .returning({ id: creditMoves.id });

  if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return created.id;
};

export interface CreditRefund {
  returnId: string;
  number: string;
  companyId: string;
  amount: number;
  at: Date;
  userId: string;
}

export const refundCredit = async (tx: Tx, orgId: string, refund: CreditRefund) => {
  await lockCredit(tx, refund.companyId);
  await tx.insert(creditMoves).values({
    orgId,
    companyId: refund.companyId,
    reason: 'return',
    amount: -refund.amount,
    returnId: refund.returnId,
    note: refund.number,
    occurredAt: refund.at,
    createdBy: refund.userId,
  });
};
