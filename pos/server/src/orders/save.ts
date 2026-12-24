import { ORPCError } from '@orpc/server';
import type { ClientConfig, TillCoupon } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { tellLeftSoon } from '#/codes/held.ts';
import { voucherOf } from '#/codes/voucher.ts';
import type { PosLink } from '#/configs/cloud.ts';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';
import { cancelWaitingInvoices } from '#/invoices/invoices.ts';
import { checkPricedAbove, onlineOnly, onlineSums, placePaid } from '#/invoices/online.ts';
import { logOrder } from '#/logs/write.ts';
import { checkStock } from '#/remainders/remainders.ts';
import { directDiscountPercent } from './discount.ts';
import { announce } from './events.ts';
import { type Line, pricedLines, totalOf } from './lines.ts';
import { nextNumber } from './numbers.ts';
import { findOrder, orderDetail, type OrderDetail } from './queries.ts';
import type { OrderInput, OrderPreview } from './shapes.ts';
import { statusAfter } from './status.ts';

export interface Till extends PosLink {
  config: ClientConfig;
  userId: string;
}

const writeLines = async (tx: Tx, orderId: string, lines: Line[], now: Date) => {
  await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));

  if (lines.length) {
    await tx.insert(orderItems).values(
      lines.map(({ id, ...line }, position) => ({
        ...line,
        id: id ?? crypto.randomUUID(),
        orderId,
        position,
        createdAt: now,
      })),
    );
  }
};

const fieldsOf = (input: OrderInput, userId: string) => ({
  type: input.type,
  userId,
  description: input.description ?? null,
  dueAt: input.dueAt ?? null,
  buyerType: input.buyerId ? (input.buyerType ?? 'customer') : null,
  buyerId: input.buyerId ?? null,
  buyerName: input.buyerId ? (input.buyerName ?? null) : null,
  deliveryInfo: input.deliveryInfo ?? null,
  directDiscount: input.directDiscount,
  directIsAmount: input.directIsAmount,
});

/** The cart's lines at the store's prices, less the cashier's direct discount, checked, and the coupon. */
const priced = (till: Till, input: OrderInput, coupon: TillCoupon | null) =>
  pricedLines(till.config, input.items, {
    directOf: (whole) => directDiscountPercent(till.config, till.userId, input, whole),
    coupon,
  });

/** The coupon the cart's order has; none on one not saved yet. */
const couponOf = async (till: Till, id: string | undefined) =>
  (id && (await findOrder(db, till.posId, id))?.coupon) || null;

/** The cart priced as saving it would, written nowhere. */
export const previewOrder = async (
  till: Till,
  input: OrderInput,
): Promise<z.input<typeof OrderPreview>> => {
  const lines = priced(till, input, await couponOf(till, input.id));

  return { lines, total: totalOf(lines) };
};

/** A new order, numbered for the day. */
const makeOrder = async (
  tx: Tx,
  till: Till,
  id: string,
  { input, total, now }: { input: OrderInput; total: number; now: Date },
) => {
  await tx.insert(orders).values({
    ...fieldsOf(input, till.userId),
    id,
    posId: till.posId,
    number: await nextNumber(tx, till.posId, till.config, now),
    status: statusAfter({ paid: false, type: input.type }),
    totalAmount: total,
    createdAt: now,
    updatedAt: now,
  });
};

/** Changes what an unpaid order comes to, never to less than was paid for it online. */
export const setTotal = async (
  tx: Tx,
  till: Till,
  before: OrderDetail,
  fields: Partial<typeof orders.$inferInsert> & { totalAmount: number },
) => {
  await checkPricedAbove(tx, before.id, fields.totalAmount);
  await tx
    .update(orders)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(orders.id, before.id));
  await placePaid(tx, till.config, await orderDetail(tx, till.posId, before.id));
};

/** Cancels the order's invoices still waiting when its new total leaves no room for them. */
export const makeRoom = async (till: Till, id: string, total: number) => {
  const { paid, waiting } = await onlineSums(db, id);

  if (waiting && total < paid + waiting) await cancelWaitingInvoices(till, id);
};

/**
 * Saves the till's cart: as the order it names, or a new one under the id the page gave it. Sent
 * again because its answer was lost, that is the order already made, changed as sent.
 */
export const saveOrder = async (till: Till, input: OrderInput) => {
  const id = input.id ?? input.newId ?? crypto.randomUUID();

  await makeRoom(till, id, totalOf(priced(till, input, await couponOf(till, id))));

  const saved = await db.transaction(async (tx) => {
    const before = input.id
      ? await orderDetail(tx, till.posId, id)
      : await findOrder(tx, till.posId, id);

    if (before?.paidAt)
      throw new ORPCError('CONFLICT', { message: 'Төлөгдсөн захиалгыг засахгүй' });

    await checkStock(tx, till, input.items, id);

    const lines = priced(till, input, before?.coupon ?? null);
    const cart = { input, total: totalOf(lines), now: new Date() };

    if (before) {
      await setTotal(tx, till, before, {
        ...fieldsOf(input, till.userId),
        status: statusAfter({ paid: false, type: input.type }),
        totalAmount: cart.total,
        // At another total what the cashier typed was for the old one.
        ...(cart.total !== before.totalAmount && onlineOnly(before)),
      });
    } else await makeOrder(tx, till, id, cart);

    await writeLines(tx, id, lines, cart.now);

    const after = await orderDetail(tx, till.posId, id);

    await logOrder(tx, {
      posId: till.posId,
      userId: till.userId,
      action: before ? 'update' : 'create',
      before,
      after,
    });

    return { before, after };
  });

  // The voucher went with the payments the cashier typed.
  if (saved.before && voucherOf(saved.before) && !voucherOf(saved.after)) tellLeftSoon(till, id);

  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return saved.after;
};
