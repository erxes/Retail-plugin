import { ORPCError } from '@orpc/server';
import type { ClientConfig } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { PosLink } from '#/configs/cloud.ts';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';
import { cancelWaitingInvoices } from '#/invoices/invoices.ts';
import { checkPricedAbove, onlineOf, onlineSums, placePaid } from '#/invoices/online.ts';
import { logOrder } from '#/logs/write.ts';
import { checkStock } from '#/remainders/remainders.ts';
import { directDiscountPercent } from './discount.ts';
import { announce } from './events.ts';
import { type Line, pricedLines } from './lines.ts';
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

/** The cart's lines at the store's prices, less the cashier's direct discount, checked. */
const priced = (till: Till, input: OrderInput) =>
  pricedLines(till.config, input.items, (left) =>
    directDiscountPercent(till.config, till.userId, input, left),
  );

/** The cart priced as saving it would, written nowhere. */
export const previewOrder = (till: Till, input: OrderInput): z.input<typeof OrderPreview> =>
  priced(till, input);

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

/**
 * The payments an edited order keeps: none the cashier typed once its total changed, as they were
 * for the old one, and always what was paid online.
 */
const keptPayments = (before: OrderDetail, total: number) =>
  total === before.totalAmount
    ? {
        cashAmount: before.cashAmount,
        mobileAmount: before.mobileAmount,
        paidAmounts: before.paidAmounts,
      }
    : { cashAmount: 0, mobileAmount: 0, paidAmounts: onlineOf(before) };

/** The order again, as the cart has it now. */
const changeOrder = async (
  tx: Tx,
  till: Till,
  before: OrderDetail,
  { input, total, now }: { input: OrderInput; total: number; now: Date },
) => {
  await checkPricedAbove(tx, before.id, total);

  const kept = keptPayments(before, total);

  await tx
    .update(orders)
    .set({
      ...fieldsOf(input, till.userId),
      ...kept,
      totalAmount: total,
      status: statusAfter({ paid: false, type: input.type }),
      updatedAt: now,
    })
    .where(eq(orders.id, before.id));
  await placePaid(tx, till.config, { ...before, ...kept, totalAmount: total });
};

/** Cancels the order's invoices still waiting when its new total leaves no room for them. */
const makeRoom = async (till: Till, id: string, total: number) => {
  const { paid, waiting } = await onlineSums(db, id);

  if (waiting && total < paid + waiting) await cancelWaitingInvoices(till, id);
};

/**
 * Saves the till's cart: as the order it names, or a new one under the id the page gave it. Sent
 * again because its answer was lost, that is the order already made, changed as sent.
 */
export const saveOrder = async (till: Till, input: OrderInput) => {
  const id = input.id ?? input.newId ?? crypto.randomUUID();
  const { lines, total } = priced(till, input);

  await makeRoom(till, id, total);

  const saved = await db.transaction(async (tx) => {
    const before = input.id
      ? await orderDetail(tx, till.posId, id)
      : await findOrder(tx, till.posId, id);

    const cart = { input, total, now: new Date() };

    if (before?.paidAt)
      throw new ORPCError('CONFLICT', { message: 'Төлөгдсөн захиалгыг засахгүй' });

    await checkStock(tx, till, input.items, id);

    if (before) await changeOrder(tx, till, before, cart);
    else await makeOrder(tx, till, id, cart);

    await writeLines(tx, id, lines, cart.now);

    const after = await orderDetail(tx, till.posId, id);

    await logOrder(tx, {
      posId: till.posId,
      userId: till.userId,
      action: before ? 'update' : 'create',
      before,
      after,
    });

    return after;
  });

  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return saved;
};
