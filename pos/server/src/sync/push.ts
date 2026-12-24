import {
  type ClientOrder,
  GIFT_VOUCHER,
  PushCoverAnswer,
  PushOrdersAnswer,
} from '@retail/api/pos-client';
import { and, asc, eq, inArray, notExists } from 'drizzle-orm';
import type { z } from 'zod';
import { voucherOf } from '#/codes/voucher.ts';
import { callRetail, mustWait, type PosLink } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { covers, orderItems, orders, receipts } from '#/db/schema.ts';
import { inTurn, oneAtATimeBy } from '#/db/turns.ts';
import { logger } from '#/logger.ts';

type Order = typeof orders.$inferSelect;

type Item = typeof orderItems.$inferSelect;

type Receipt = typeof receipts.$inferSelect;

/** A receipt as retail keeps it: the hub's own bookkeeping stays here. */
const wireReceipt = ({
  posId: _posId,
  orderId: _orderId,
  registerNumber: _registerNumber,
  sentAt: _sentAt,
  createdBy: _createdBy,
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...receipt
}: Receipt) => receipt;

const BATCH = 50;

/**
 * What the order has of coupons and vouchers, as retail keeps them: the coupon off the whole order,
 * not the lines, and only one that took something off; the voucher beside the other payments.
 */
const wireCodes = (order: Order, items: Item[]) => {
  const couponDiscount = items.reduce((sum, item) => sum + item.couponDiscount, 0);
  const voucher = voucherOf(order);

  return {
    couponId: couponDiscount ? order.coupon?.id : null,
    couponDiscount,
    voucherId: voucher?.info.voucherId,
    voucherAmount: voucher?.amount,
  };
};

/** The order as `/pos-client/orders` takes it, with the receipts the hub issued for it. */
const wireOrder = (
  order: Order,
  items: Item[],
  issued: Receipt[],
): z.input<typeof ClientOrder> => ({
  id: order.id,
  number: order.number,
  status: order.status,
  type: order.type,
  description: order.description,
  userId: order.userId,
  buyerType: order.buyerType,
  buyerId: order.buyerId,
  totalAmount: order.totalAmount,
  createdAt: order.createdAt,
  paidAt: order.paidAt,
  dueAt: order.dueAt,
  cashAmount: order.cashAmount,
  mobileAmount: order.mobileAmount,
  paidAmounts: order.paidAmounts.filter((paid) => paid.type !== GIFT_VOUCHER),
  ...wireCodes(order, items),
  deliveryInfo: order.deliveryInfo,
  returnInfo: order.returnInfo,
  lines: items.map((item) => ({
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discount: item.discount - item.couponDiscount,
    description: item.description,
  })),
  receipts: issued.map(wireReceipt),
});

/** Keeps what came of a pushed order: one changed again while on its way stays pending. */
const settle = (sent: Order, outcome: { id?: string; error?: string }) =>
  db
    .update(orders)
    .set(
      outcome.error
        ? { syncState: 'refused', syncError: outcome.error }
        : {
            syncState: 'synced',
            syncError: null,
            syncedAt: new Date(),
            retailId: outcome.id ?? null,
          },
    )
    .where(and(eq(orders.id, sent.id), eq(orders.updatedAt, sent.updatedAt)));

/** Sends these orders to retail; each is marked synced, or refused with why. */
const send = async (pos: PosLink, batch: Order[]): Promise<void> => {
  const ids = batch.map((order) => order.id);

  const items = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, ids))
    .orderBy(asc(orderItems.position));

  const issued = await db
    .select()
    .from(receipts)
    .where(inArray(receipts.orderId, ids))
    .orderBy(asc(receipts.createdAt));

  const body = {
    orders: batch.map((order) =>
      wireOrder(
        order,
        items.filter((item) => item.orderId === order.id),
        issued.filter((receipt) => receipt.orderId === order.id),
      ),
    ),
  };

  const answer = await callRetail(pos, '/orders', PushOrdersAnswer, body).catch(
    (error: unknown) => {
      if (mustWait(error) || !(error instanceof Error)) throw error;

      return error;
    },
  );

  if (!(answer instanceof Error)) {
    const outcomes = new Map(answer.orders.map((outcome) => [outcome.clientId, outcome]));

    // Every order sent is settled, or a full batch of ones left waiting would go again at once.
    await inTurn(batch, (order) =>
      settle(order, outcomes.get(order.id) ?? { error: 'erxes энэ захиалгад хариу өгсөнгүй' }),
    );

    return;
  }

  // None of them got in: one can't be read, or together they are too big for a proxy on the way. In
  // halves the others get through, and what is wrong is left alone with why.
  const [order, ...others] = batch;
  const half = Math.ceil(batch.length / 2);

  if (order && !others.length) await settle(order, { error: answer.message });
  else await inTurn([batch.slice(0, half), batch.slice(half)], (part) => send(pos, part));
};

/** An order whose eBarimt receipt is still to come: it goes with it, and stays here to be found. */
const receiptToCome = db
  .select({ id: receipts.id })
  .from(receipts)
  .where(and(eq(receipts.orderId, orders.id), eq(receipts.status, 'pending')));

/** Sends the POS's waiting orders, the first paid first, batch by batch until one isn't full. */
const pushOrders = async (pos: PosLink): Promise<void> => {
  const waiting = await db
    .select()
    .from(orders)
    .where(
      and(eq(orders.posId, pos.posId), eq(orders.syncState, 'pending'), notExists(receiptToCome)),
    )
    .orderBy(asc(orders.paidAt))
    .limit(BATCH);

  if (waiting.length) await send(pos, waiting);

  if (waiting.length === BATCH) await pushOrders(pos);
};

const pushCovers = async (pos: PosLink) => {
  const waiting = await db
    .select()
    .from(covers)
    .where(and(eq(covers.posId, pos.posId), eq(covers.syncState, 'pending')));

  await Promise.all(
    waiting.map((cover) =>
      callRetail(pos, '/covers', PushCoverAnswer, {
        id: cover.id,
        status: cover.status,
        beginAt: cover.beginAt,
        endAt: cover.endAt,
        description: cover.description,
        userId: cover.userId,
        details: cover.details,
      }).then(
        () =>
          db
            .update(covers)
            .set({ syncState: 'synced', syncError: null })
            .where(eq(covers.id, cover.id)),
        async (error: unknown) => {
          if (mustWait(error) || !(error instanceof Error)) throw error;

          await db
            .update(covers)
            .set({ syncState: 'refused', syncError: error.message })
            .where(eq(covers.id, cover.id));
        },
      ),
    ),
  );
};

const oneOfPos = oneAtATimeBy();

/**
 * Pushes the POS's outbox: its paid orders, then its confirmed cash-ups. One push of a POS at a time,
 * whoever asks: two at once would send the same orders twice.
 */
export const pushOutbox = (pos: PosLink) =>
  oneOfPos(pos.posId, async () => {
    await pushOrders(pos);
    await pushCovers(pos);
  });

/** Puts what retail refused back in the outbox: what refused it may have passed. */
export const waitAgain = async (posId: string) => {
  await db
    .update(orders)
    .set({ syncState: 'pending' })
    .where(and(eq(orders.posId, posId), eq(orders.syncState, 'refused')));
  await db
    .update(covers)
    .set({ syncState: 'pending' })
    .where(and(eq(covers.posId, posId), eq(covers.syncState, 'refused')));
};

/** Pushes what waits, and what retail refused before too. */
export const sendAgain = async (pos: PosLink) => {
  await waitAgain(pos.posId);
  await pushOutbox(pos);
};

/** `sendAgain`, its failure only logged: the next round of the outbox sends the rest. */
export const sendAgainQuietly = (pos: PosLink) =>
  sendAgain(pos).catch((error: unknown) => {
    logger.warn({ err: error, posId: pos.posId }, 'what waits goes with the next round');
  });
