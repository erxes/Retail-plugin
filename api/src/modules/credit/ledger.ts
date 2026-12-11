import { ORPCError } from '@orpc/server';
import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { b2bStores, creditMoves } from '#/db/schema.ts';
import { settingsOf } from '#/modules/b2b/settings.ts';
import { toMinor } from '#/money.ts';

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

export interface CreditOrder {
  id: string;
  number: string;
  status: string;
  companyId: string | null;
  creditAmount: number;
  paidAt: Date | null;
  createdBy: string;
}

const termsOf = async (tx: Tx, companyId: string) => {
  const [store] = await tx
    .select({
      status: b2bStores.status,
      creditLimit: b2bStores.creditLimit,
      creditDays: b2bStores.creditDays,
    })
    .from(b2bStores)
    .where(eq(b2bStores.companyId, companyId));

  if (!store || store.status !== 'active' || store.creditLimit <= 0)
    throw refused('The company has no credit: approve it as a B2B store with a limit');

  return { limit: toMinor(store.creditLimit), days: store.creditDays };
};

export const settleCredit = async (tx: Tx, orgId: string, order: CreditOrder) => {
  const wants = order.status === 'paid' && order.creditAmount > 0;

  if (!order.companyId) {
    if (wants) throw refused('Only a company buys on credit');

    return;
  }

  await lockCredit(tx, order.companyId);
  await tx
    .delete(creditMoves)
    .where(and(eq(creditMoves.orderId, order.id), eq(creditMoves.reason, 'charge')));

  if (!wants) return;

  const terms = await termsOf(tx, order.companyId);
  const paidAt = order.paidAt ?? new Date();
  const standing = await standingOf(tx, order.companyId, paidAt);

  if (standing.overdue > 0 && (await settingsOf(tx)).blockOverdueCredit)
    throw refused('The company has overdue debt: it buys for cash until it pays');

  if (standing.balance + order.creditAmount > terms.limit)
    throw refused('The order goes over the company’s credit limit');

  await tx.insert(creditMoves).values({
    orgId,
    companyId: order.companyId,
    reason: 'charge',
    amount: order.creditAmount,
    orderId: order.id,
    dueAt: new Date(paidAt.getTime() + terms.days * DAY_MS),
    note: order.number,
    occurredAt: paidAt,
    createdBy: order.createdBy,
  });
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
