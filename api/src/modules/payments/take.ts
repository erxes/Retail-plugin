import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import {
  b2bStores,
  creditMoves,
  orderPayments,
  orders,
  PAYMENT_METHODS,
  places,
  returnLines,
  returns,
} from '#/db/schema.ts';
import { settingsOf } from '#/modules/b2b/settings.ts';
import { lockCredit, standingOf } from '#/modules/credit/ledger.ts';
import { orderWithLines } from '#/modules/selling/rows.ts';
import { syncOrder } from '#/modules/selling/sync.ts';
import { vatOf } from '#/modules/selling/totals.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(orderPayments);

export { columns as paymentColumns };

export const OrderPayment = createSelectSchema(orderPayments).omit({ orgId: true });

/**
 * One way a delivered order is paid, as at a till: the cash a driver takes, a transfer to one of
 * the place's accounts (its `type`), the customer's points worth an amount, or what the shop
 * leaves on its credit.
 */
export const PaymentLine = z.object({
  method: z.enum(PAYMENT_METHODS),
  type: z.string().trim().min(1).max(50).optional(),
  amount: z.number().int().positive(),
  /** The bank's transaction number, when the transfer is already seen in the account. */
  reference: z.string().trim().min(1).max(100).optional(),
});

export type PaymentLine = z.infer<typeof PaymentLine>;

const refused = (message: string) => new ORPCError('PAYMENT_REFUSED', { status: 400, message });

type Member = Pick<PluginMember, 'orgId' | 'userId' | 'can'>;

/** What the buyer keeps of an order, in money: its total less what its received returns refund. */
const keptValue = async (tx: Tx, order: { id: string; total: number }) => {
  const [row] = await tx
    .select({ amount: sql`coalesce(sum(${returnLines.amount}), 0)`.mapWith(Number) })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(and(eq(returns.orderId, order.id), eq(returns.status, 'received')));

  return order.total - (row?.amount ?? 0);
};

const sumOf = (lines: PaymentLine[], method: PaymentLine['method']) =>
  lines.filter((line) => line.method === method).reduce((sum, line) => sum + line.amount, 0);

/** A transfer goes to one of the payment types the place takes on delivery. */
const titlesOf = async (tx: Tx, branchId: string) => {
  const [place] = await tx
    .select({ paymentTypes: places.paymentTypes })
    .from(places)
    .where(eq(places.branchId, branchId));

  return new Map((place?.paymentTypes ?? []).map((type) => [type.type, type.title]));
};

interface Taking {
  id: string;
  number: string;
  branchId: string;
  companyId: string | null;
  customerId: string | null;
  payment: (typeof orders.$inferSelect)['payment'];
  total: number;
  subtotal: number;
  pointsSpent: number;
  pointsDiscount: number;
  creditAmount: number;
}

/**
 * Spends the customer's points as a discount on a delivered order, once: the order's total and
 * its charge to the shop's credit come down by what they are worth.
 */
const spendPoints = async (tx: Tx, order: Taking, amount: number) => {
  if (amount === 0) return;

  if (!order.customerId) throw refused('Points need the customer who spends them');

  const { pointValue } = await settingsOf(tx);

  if (pointValue === 0) throw refused('Points are not spent here: set what a point is worth');

  if (amount % pointValue !== 0)
    throw refused(`Points are spent whole: each is worth ${pointValue}`);

  const total = order.total - amount;

  await tx
    .update(orders)
    .set({
      pointsSpent: order.pointsSpent + amount / pointValue,
      pointsDiscount: order.pointsDiscount + amount,
      total,
      vat: vatOf(total),
      creditAmount: order.creditAmount > 0 ? Math.max(0, order.creditAmount - amount) : 0,
    })
    .where(eq(orders.id, order.id));
};

/**
 * What the shop leaves on credit falls due after its credit days, within its limit; a driver
 * cannot go past what the store was given.
 */
const leaveOnCredit = async (tx: Tx, order: Taking, amount: number, at: Date) => {
  if (amount === 0) return;

  if (!order.companyId || order.creditAmount === 0)
    throw refused('Only a shop the order is charged to leaves some on credit');

  const [store] = await tx
    .select({ creditLimit: b2bStores.creditLimit, creditDays: b2bStores.creditDays })
    .from(b2bStores)
    .where(eq(b2bStores.companyId, order.companyId));

  if (!store || store.creditLimit <= 0)
    throw refused('The shop has no credit: approve it with a limit first');

  const dueAt = new Date(at.getTime() + store.creditDays * 86_400_000);

  await tx
    .update(creditMoves)
    .set({ dueAt })
    .where(and(eq(creditMoves.orderId, order.id), eq(creditMoves.reason, 'charge')));
};

/** The shop's debt stays within its limit once what it paid now came off. */
const checkLimit = async (tx: Tx, companyId: string, at: Date) => {
  const [store] = await tx
    .select({ creditLimit: b2bStores.creditLimit })
    .from(b2bStores)
    .where(eq(b2bStores.companyId, companyId));

  const { balance, overdue } = await standingOf(tx, companyId, at);

  if (overdue > 0 && (await settingsOf(tx)).blockOverdueCredit)
    throw refused('The shop has overdue debt: it leaves nothing more on credit');

  if (balance > (store?.creditLimit ?? 0))
    throw refused('What the shop leaves on credit goes over its limit');
};

/** Money a payment line brings in pays the shop's debt back, once. */
const repay = async (
  tx: Tx,
  member: Member,
  order: Pick<Taking, 'companyId' | 'creditAmount' | 'number'>,
  line: { id: string; amount: number; method: 'cash' | 'transfer' },
  at: Date,
) => {
  if (!order.companyId || order.creditAmount === 0) return;

  await tx
    .insert(creditMoves)
    .values({
      orgId: member.orgId,
      companyId: order.companyId,
      reason: 'repayment',
      amount: -line.amount,
      method: line.method === 'cash' ? 'cash' : 'bank',
      paymentId: line.id,
      note: order.number,
      occurredAt: at,
      createdBy: member.userId,
    })
    .onConflictDoNothing({ target: [creditMoves.orgId, creditMoves.paymentId] });
};

/** Whether a bank transaction pays another order already: it pays one payment once. */
const referenceTaken = async (tx: Tx, type: string, reference: string, orderId?: string) => {
  const [taken] = await tx
    .select({ orderId: orderPayments.orderId })
    .from(orderPayments)
    .where(and(eq(orderPayments.type, type), eq(orderPayments.reference, reference)));

  return taken !== undefined && taken.orderId !== orderId;
};

/** Whether the member may hand goods over for less than they are worth. */
const decidesShort = (member: Member) =>
  member.can(PERMISSIONS.creditManage) || member.can(PERMISSIONS.orderAccept);

/**
 * How a delivered order is paid, split as at a till: points come off its total once, cash and
 * confirmed transfers pay the shop's debt back, credit falls due by the shop's terms. A shop on
 * credit terms may pay less; cash on delivery is paid in full unless a manager hands it over
 * short. Nothing moves to credit by itself. What was planned for the order gives way to this.
 */
export const takePayments = async (
  tx: Tx,
  member: Member,
  order: Taking,
  lines: PaymentLine[],
  { tripId, at }: { tripId: string | null; at: Date },
) => {
  const titles = await titlesOf(tx, order.branchId);

  await inTurn(lines, async (line) => {
    if (line.method === 'transfer' && (!line.type || !titles.has(line.type)))
      throw refused('Pick one of the place’s payment types for a transfer');

    if (line.method !== 'transfer' && (line.type || line.reference))
      throw refused('Only a transfer names a payment type and a bank reference');

    if (line.reference && (await referenceTaken(tx, line.type ?? '', line.reference, order.id)))
      throw refused('This bank transaction pays another order already');
  });

  const points = sumOf(lines, 'points');

  if (points > 0) {
    await spendPoints(tx, order, points);
    // The charge comes down with the total before its due date is set.
    await syncOrder(tx, member.orgId, await orderWithLines(tx, order.id));
  }

  const kept = await keptValue(tx, { id: order.id, total: order.total - points });
  const money = sumOf(lines, 'cash') + sumOf(lines, 'transfer');
  const credit = sumOf(lines, 'credit');
  const charged = order.companyId !== null && order.creditAmount > 0;

  if (money + credit > kept) throw refused(`The payments come to more than the ${kept} it costs`);

  if (!charged && money !== kept)
    throw refused(`Without credit the buyer pays what they keep: ${kept}`);

  if (charged && order.payment === 'cod' && money + credit < kept && !decidesShort(member))
    throw refused(`The shop pays ${kept} on delivery; a manager decides to hand it over short`);

  await tx.delete(orderPayments).where(eq(orderPayments.orderId, order.id));

  const saved = lines.length
    ? await tx
        .insert(orderPayments)
        .values(
          lines.map((line) => ({
            orgId: member.orgId,
            orderId: order.id,
            method: line.method,
            type: line.type ?? null,
            title: line.type ? (titles.get(line.type) ?? line.type) : '',
            amount: line.amount,
            status:
              line.method === 'transfer' && !line.reference
                ? ('pending' as const)
                : ('confirmed' as const),
            reference: line.reference ?? null,
            tripId: line.method === 'cash' ? tripId : null,
            confirmedBy: line.method === 'transfer' && !line.reference ? null : member.userId,
            confirmedAt: line.method === 'transfer' && !line.reference ? null : at,
            createdBy: member.userId,
          })),
        )
        .returning(columns)
    : [];

  if (order.companyId) await lockCredit(tx, order.companyId);

  for (const line of saved)
    if ((line.method === 'cash' || line.method === 'transfer') && line.status === 'confirmed')
      await repay(tx, member, order, { id: line.id, amount: line.amount, method: line.method }, at);

  await leaveOnCredit(tx, order, credit, at);

  if (credit > 0 && order.companyId) await checkLimit(tx, order.companyId, at);

  await tx
    .update(orders)
    .set({ cashAmount: sumOf(lines, 'cash'), mobileAmount: sumOf(lines, 'transfer') })
    .where(eq(orders.id, order.id));

  return { points, transfers: sumOf(lines, 'transfer') };
};

/** A pending transfer seen in the account: it pays the shop's debt back now, once. */
export const confirmTransfer = async (
  tx: Tx,
  member: Member,
  { id, reference, at }: { id: string; reference: string; at: Date },
) => {
  const [line] = await tx
    .select(columns)
    .from(orderPayments)
    .where(eq(orderPayments.id, id))
    .for('update');

  if (!line) throw new ORPCError('NOT_FOUND', { message: 'No such payment' });

  if (line.method !== 'transfer') throw refused('Only a transfer is matched to the account');

  if (line.status === 'confirmed') return line;

  if (line.status !== 'pending')
    throw refused('The payment is only planned: deliver the order first');

  if (await referenceTaken(tx, line.type ?? '', reference))
    throw refused('This bank transaction pays another order already');

  await tx
    .update(orderPayments)
    .set({ status: 'confirmed', reference, confirmedBy: member.userId, confirmedAt: at })
    .where(eq(orderPayments.id, id));

  const [order] = await tx
    .select({
      id: orders.id,
      number: orders.number,
      companyId: orders.companyId,
      creditAmount: orders.creditAmount,
    })
    .from(orders)
    .where(eq(orders.id, line.orderId));

  if (order?.companyId) {
    await lockCredit(tx, order.companyId);
    await repay(tx, member, order, { id: line.id, amount: line.amount, method: 'transfer' }, at);
  }

  const [confirmed] = await tx.select(columns).from(orderPayments).where(eq(orderPayments.id, id));

  if (!confirmed) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return confirmed;
};
