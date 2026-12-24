import { ORPCError } from '@orpc/server';
import type { ClientConfig, PaidAmount } from '@retail/api/pos-client';
import { and, asc, eq, inArray, sum } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { invoices, orders } from '#/db/schema.ts';
import { type OrderDetail, paidSum } from '#/orders/queries.ts';

// What payers paid through an order's invoices. The bank has that money, so it stays on the order:
// a cashier takes back only what they typed, and the payer gets theirs back by returning the sale.

const refused = (message: string) => new ORPCError('CONFLICT', { message });

/** Whether a payment came by an invoice; the others the cashier typed. */
const isOnline = (paid: PaidAmount) => paid.info?.invoiceId !== undefined;

/** The payments on an order that its payers made online. */
const onlineOf = (order: Pick<OrderDetail, 'paidAmounts'>) => order.paidAmounts.filter(isOnline);

/** What stays paid when the payments the cashier typed go. */
export const onlineOnly = (order: Pick<OrderDetail, 'paidAmounts'>) => ({
  cashAmount: 0,
  mobileAmount: 0,
  paidAmounts: onlineOf(order),
});

/** The order's paid invoices that are not on it: there was no room beside what the cashier typed. */
const unplacedOf = async (tx: Tx, order: Pick<OrderDetail, 'id' | 'paidAmounts'>) => {
  const placed = new Set(order.paidAmounts.map((paid) => paid.info?.invoiceId));

  const paid = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.orderId, order.id), eq(invoices.status, 'paid')))
    .orderBy(asc(invoices.createdAt));

  return paid.filter((invoice) => !placed.has(invoice.id));
};

/**
 * Puts what its payers paid online on an unpaid order, each invoice once and as its gateway's
 * payment. Answers with those put now; one with no room is left for `clearPayments` to make it.
 */
export const placePaid = async (tx: Tx, config: ClientConfig, order: OrderDetail) => {
  const placed: PaidAmount[] = [];
  let room = order.totalAmount - paidSum(order);

  for (const { id, gatewayId, amount } of await unplacedOf(tx, order)) {
    if (amount <= room) {
      const gateway = config.paymentGateways.find((one) => one.id === gatewayId);

      room -= amount;
      placed.push({ type: gateway?.key ?? 'gateway', amount, info: { invoiceId: id, gatewayId } });
    }
  }

  if (placed.length) {
    await tx
      .update(orders)
      .set({ paidAmounts: [...order.paidAmounts, ...placed], updatedAt: new Date() })
      .where(eq(orders.id, order.id));
  }

  return placed;
};

/** What the order's payers paid online, and what its invoices still waiting ask for. */
export const onlineSums = async (tx: Tx, orderId: string) => {
  const sums = await tx
    .select({ status: invoices.status, amount: sum(invoices.amount).mapWith(Number) })
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), inArray(invoices.status, ['paid', 'pending'])))
    .groupBy(invoices.status);

  const of = (status: 'paid' | 'pending') => sums.find((one) => one.status === status)?.amount ?? 0;

  return { paid: of('paid'), waiting: of('pending') };
};

const STILL_WAITS =
  'Энэ захиалгын QR төлбөрийг цуцалж чадсангүй, төлөгдсөн байж магадгүй: интернэтээ шалгаад дахин оролдоно уу';

/** Refuses to delete an order with money the bank has, or may have. */
export const checkNoneOnline = async (tx: Tx, orderId: string) => {
  const { paid, waiting } = await onlineSums(tx, orderId);

  if (paid) {
    throw refused(
      'Энэ захиалгыг онлайнаар төлсөн тул устгахгүй: төлбөрийг дуусгаад, мөнгийг буцаах бол түүхээс буцаана уу',
    );
  }

  if (waiting) throw refused(STILL_WAITS);
};

/** Refuses to price an order below what the bank has, or may have, for it. */
export const checkPricedAbove = async (tx: Tx, orderId: string, total: number) => {
  const { paid, waiting } = await onlineSums(tx, orderId);

  if (total >= paid + waiting) return;

  throw refused(
    waiting
      ? STILL_WAITS
      : 'Захиалгын дүн онлайнаар төлсөн дүнгээс бага байж болохгүй: бараагаа нэмэх, эсвэл төлбөрийг дуусгаад түүхээс буцаана уу',
  );
};

/** Refuses to take back what the bank has: there is nothing the cashier typed to take off. */
export const checkTyped = (order: OrderDetail) => {
  const online = onlineOf(order).reduce((total, paid) => total + paid.amount, 0);

  if (online && online === paidSum(order)) {
    throw refused(
      'Онлайнаар төлсөн төлбөрийг цуцлахгүй: захиалгыг дуусгаад, мөнгийг буцаах бол түүхээс буцаана уу',
    );
  }
};

/** Refuses to close a sale a payer paid online too: what the cashier typed left it no room. */
export const checkPaidOnce = async (tx: Tx, order: OrderDetail) => {
  if (
    onlineOf(order).length === order.paidAmounts.length &&
    !order.cashAmount &&
    !order.mobileAmount
  )
    return;

  if ((await unplacedOf(tx, order)).length) {
    throw refused(
      'Энэ захиалгыг онлайнаар бас төлсөн байна: «Төлбөр цуцлах» дарж үлдэгдлээ дахин шалгаад, илүү авсан мөнгөө буцаана уу',
    );
  }
};
