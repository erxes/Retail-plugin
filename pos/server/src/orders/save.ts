import { randomUUID } from 'node:crypto';
import { ORPCError } from '@orpc/server';
import type { ClientConfig } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';
import { logOrder } from '#/logs/write.ts';
import { checkStock, stockOf } from '#/remainders/remainders.ts';
import { directDiscountPercent } from './discount.ts';
import { announce } from './events.ts';
import { type Line, pricedLines } from './lines.ts';
import { nextNumber } from './numbers.ts';
import { orderDetail, type OrderDetail } from './queries.ts';
import type { OrderInput, OrderPreview } from './shapes.ts';
import { statusAfter } from './status.ts';

export interface Till {
  posId: string;
  /** The POS's token for the retail API. */
  token: string;
  config: ClientConfig;
  userId: string;
}

const writeLines = async (tx: Tx, orderId: string, lines: Line[], now: Date) => {
  await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));

  if (lines.length) {
    await tx.insert(orderItems).values(
      lines.map(({ id, ...line }, position) => ({
        ...line,
        id: id ?? randomUUID(),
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

const editable = (order: OrderDetail) => {
  if (order.paidAt) throw new ORPCError('CONFLICT', { message: 'Төлөгдсөн захиалгыг засахгүй' });

  return order;
};

/** A new order from the till's cart, numbered for the day. */
export const addOrder = async (till: Till, input: OrderInput) => {
  checkStock(till.config, await stockOf(till.posId), input.items);

  const { lines, total } = priced(till, input);
  const now = new Date();
  const id = randomUUID();

  const saved = await db.transaction(async (tx) => {
    await tx.insert(orders).values({
      ...fieldsOf(input, till.userId),
      id,
      posId: till.posId,
      number: await nextNumber(tx, till.posId, till.config.pos, now),
      status: statusAfter({ paid: false, type: input.type }),
      totalAmount: total,
      createdAt: now,
      updatedAt: now,
    });

    await writeLines(tx, id, lines, now);

    const after = await orderDetail(tx, till.posId, id);

    await logOrder(tx, {
      posId: till.posId,
      userId: till.userId,
      action: 'create',
      before: null,
      after,
    });

    return after;
  });

  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return saved;
};

/** The payments an edited order keeps: none once its total changed, as they were for the old one. */
const keptPayments = (before: OrderDetail, total: number) =>
  total === before.totalAmount
    ? {
        cashAmount: before.cashAmount,
        mobileAmount: before.mobileAmount,
        paidAmounts: before.paidAmounts,
      }
    : { cashAmount: 0, mobileAmount: 0, paidAmounts: [] };

/** The order again from the till's cart. */
export const editOrder = async (till: Till, id: string, input: OrderInput) => {
  checkStock(till.config, await stockOf(till.posId, id), input.items);

  const { lines, total } = priced(till, input);

  const saved = await db.transaction(async (tx) => {
    const before = editable(await orderDetail(tx, till.posId, id));
    const now = new Date();

    await tx
      .update(orders)
      .set({
        ...fieldsOf(input, till.userId),
        ...keptPayments(before, total),
        totalAmount: total,
        status: statusAfter({ paid: false, type: input.type }),
        updatedAt: now,
      })
      .where(eq(orders.id, id));

    await writeLines(tx, id, lines, now);

    const after = await orderDetail(tx, till.posId, id);

    await logOrder(tx, { posId: till.posId, userId: till.userId, action: 'update', before, after });

    return after;
  });

  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return saved;
};
