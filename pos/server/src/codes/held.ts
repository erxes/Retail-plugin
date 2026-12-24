import { CodesLeft } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import { callRetail, isDisconnected, needsInternet, type PosLink } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';
import { oneAtATimeBy } from '#/db/turns.ts';
import { logger } from '#/logger.ts';
import { findOrder, type OrderDetail } from '#/orders/queries.ts';
import { voucherOf } from './voucher.ts';

// Retail holds the coupon and the voucher on an unpaid order for it, so no other till uses them. Taken
// off, they are free once retail hears of it: soon with the internet, else when the order comes paid,
// or before it is deleted.

/** One word of an order's codes with retail at a time: the last says what the order has. */
export const inTurnOf = oneAtATimeBy();

/** The coupon and the voucher the order has, by retail's ids. */
export const codesOf = (order: Pick<OrderDetail, 'coupon' | 'paidAmounts'>) => ({
  couponId: order.coupon?.id ?? null,
  voucherId: voucherOf(order)?.info.voucherId ?? null,
});

export const markHeld = (id: string, codesHeld: boolean) =>
  db.update(orders).set({ codesHeld }).where(eq(orders.id, id));

const tell = (pos: PosLink, id: string, has: ReturnType<typeof codesOf>) =>
  callRetail(pos, '/codes/left', CodesLeft, { orderId: id, ...has }, { timeoutMs: 10_000 });

/** Tells retail what the order still has, in its turn; the cashier doesn't wait for it. */
export const tellLeftSoon = (pos: PosLink, id: string) => {
  void inTurnOf(id, async () => {
    const order = await findOrder(db, pos.posId, id);

    // Deleted, it let them go; paid, it comes to retail with what it has.
    if (!order || order.paidAt) return;

    const has = codesOf(order);

    await tell(pos, id, has);
    await markHeld(id, Boolean(has.couponId ?? has.voucherId));
  }).catch((error: unknown) => {
    logger.warn(
      { err: error, orderId: id },
      'retail holds a code for an order that has it no more',
    );
  });
};

/**
 * Lets go of all retail holds for an order before it is deleted, as nothing says so after. A device
 * retail takes no more can't: the office frees them there.
 */
export const letGo = (pos: PosLink, id: string) =>
  inTurnOf(id, () =>
    needsInternet(
      tell(pos, id, { couponId: null, voucherId: null }),
      'Энэ захиалгын купон, ваучерыг чөлөөлөхөд интернэт хэрэгтэй: холболтоо шалгаад дахин оролдоно уу',
    ).then(
      () => undefined,
      (error: unknown) => {
        if (!isDisconnected(error)) throw error;
      },
    ),
  );
