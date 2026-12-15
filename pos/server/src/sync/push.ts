import { type ClientOrder, PushCoverAnswer, PushOrdersAnswer } from '@retail/api/pos-client';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { callRetail } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { covers, orderItems, orders, poses, receipts } from '#/db/schema.ts';

type Order = typeof orders.$inferSelect;

type Item = typeof orderItems.$inferSelect;

type Receipt = typeof receipts.$inferSelect;

/** A receipt as sales keeps it: the hub's own bookkeeping stays here. */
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
  paidAmounts: order.paidAmounts,
  deliveryInfo: order.deliveryInfo,
  returnInfo: order.returnInfo,
  lines: items.map((item) => ({
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountPercent: item.discountPercent,
    discount: item.discount,
    description: item.description,
  })),
  receipts: issued.map(wireReceipt),
});

/** Sends a POS's waiting orders to retail; each is marked synced, or refused with why. */
const pushOrders = async (posId: string, token: string) => {
  const waiting = await db
    .select()
    .from(orders)
    .where(and(eq(orders.posId, posId), eq(orders.syncState, 'pending')))
    .orderBy(asc(orders.paidAt))
    .limit(BATCH);

  if (!waiting.length) return 0;

  const items = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        waiting.map((order) => order.id),
      ),
    )
    .orderBy(asc(orderItems.position));

  const issued = await db
    .select()
    .from(receipts)
    .where(
      inArray(
        receipts.orderId,
        waiting.map((order) => order.id),
      ),
    )
    .orderBy(asc(receipts.createdAt));

  const answer = await callRetail(token, '/orders', PushOrdersAnswer, {
    orders: waiting.map((order) =>
      wireOrder(
        order,
        items.filter((item) => item.orderId === order.id),
        issued.filter((receipt) => receipt.orderId === order.id),
      ),
    ),
  });

  // One changed again while it was on its way stays pending for the next push.
  await Promise.all(
    answer.orders.map((outcome) => {
      const sent = waiting.find((order) => order.id === outcome.clientId);

      return db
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
        .where(
          and(
            eq(orders.id, outcome.clientId),
            eq(orders.updatedAt, sent?.updatedAt ?? new Date(0)),
          ),
        );
    }),
  );

  return waiting.length;
};

const pushCovers = async (posId: string, token: string) => {
  const waiting = await db
    .select()
    .from(covers)
    .where(and(eq(covers.posId, posId), eq(covers.syncState, 'pending')));

  await Promise.all(
    waiting.map((cover) =>
      callRetail(token, '/covers', PushCoverAnswer, {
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
          // Out of reach: it waits for the next push.
          if (!(error instanceof ORPCError) || error.code === 'SERVICE_UNAVAILABLE') throw error;

          await db
            .update(covers)
            .set({ syncState: 'refused', syncError: error.message })
            .where(eq(covers.id, cover.id));
        },
      ),
    ),
  );
};

/** Pushes batches until one isn't full. */
const pushAllOrders = async (posId: string, token: string): Promise<void> => {
  if ((await pushOrders(posId, token)) === BATCH) await pushAllOrders(posId, token);
};

/** Pushes every POS's outbox. */
export const pushOutbox = async (posId?: string) => {
  const targets = await db
    .select({ id: poses.id, token: poses.token })
    .from(poses)
    .where(posId ? eq(poses.id, posId) : undefined);

  await Promise.all(
    targets.map(async (pos) => {
      await pushAllOrders(pos.id, pos.token);
      await pushCovers(pos.id, pos.token);
    }),
  );
};
