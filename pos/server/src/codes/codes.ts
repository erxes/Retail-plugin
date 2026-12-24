import { ORPCError } from '@orpc/server';
import { GIFT_VOUCHER, TillCode, type TillCoupon } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { callRetail, mustWait, needsInternet } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';
import { inTurn } from '#/db/turns.ts';
import { onlineOnly } from '#/invoices/online.ts';
import { logOrder } from '#/logs/write.ts';
import { subtotalOf, totalOf, withCoupon } from '#/orders/lines.ts';
import { changed, unpaid } from '#/orders/payments.ts';
import { orderDetail, type OrderDetail, paidSum } from '#/orders/queries.ts';
import { makeRoom, setTotal, type Till } from '#/orders/save.ts';
import { codesOf, inTurnOf, markHeld, tellLeftSoon } from './held.ts';
import { type VoucherPaid, voucherOf } from './voucher.ts';

// Coupons and gift vouchers at the till. The cashier types or scans a code; retail says which of the
// two it is and holds it for the order (`held.ts`). That needs the internet, selling with it does not.
// A coupon comes off the order's lines; a voucher is a payment, as cash is.

export const CodeInput = z.object({
  id: z.string().min(1),
  code: z.string().trim().min(1, 'Кодоо оруулна уу').max(200),
});

const refused = (message: string) => new ORPCError('BAD_REQUEST', { message });

/**
 * Puts a coupon on an unpaid order, or takes it off. What is paid already stays, but for what the
 * cashier typed when the new total is less.
 */
const setCoupon = async (till: Till, id: string, coupon: TillCoupon | null) => {
  const { items } = await orderDetail(db, till.posId, id);

  await makeRoom(till, id, totalOf(withCoupon(items, coupon)));

  return changed(till, id, async (tx, found) => {
    const before = unpaid(found);
    const lines = withCoupon(before.items, coupon);
    const totalAmount = totalOf(lines);

    await setTotal(tx, till, before, {
      coupon,
      totalAmount,
      ...(paidSum(before) > totalAmount && onlineOnly(before)),
    });
    await inTurn(lines, ({ id: lineId, discount, couponDiscount, discountPercent }) =>
      tx
        .update(orderItems)
        .set({ discount, couponDiscount, discountPercent })
        .where(eq(orderItems.id, lineId)),
    );
    await logOrder(tx, {
      posId: till.posId,
      userId: till.userId,
      action: 'update',
      before,
      after: await orderDetail(tx, till.posId, id),
    });
  });
};

type Voucher = NonNullable<TillCode['voucher']>;

/** Pays what the order has left with the voucher, or as much of it as that is worth. */
const payWith = (till: Till, id: string, { id: voucherId, code, amount: value }: Voucher) =>
  changed(till, id, async (tx, found) => {
    const order = unpaid(found);
    const left = order.totalAmount - paidSum(order);

    if (left <= 0) throw refused('Захиалга бүрэн төлөгдсөн тул ваучер ашиглахгүй');

    const paid: VoucherPaid = {
      type: GIFT_VOUCHER,
      amount: Math.min(value, left),
      info: { voucherId, code, value },
    };

    await tx
      .update(orders)
      .set({ paidAmounts: [...order.paidAmounts, paid], updatedAt: new Date() })
      .where(eq(orders.id, id));
  });

/** What retail says the code is, held for the order from then on. */
const askRetail = async (till: Till, order: OrderDetail, code: string) => {
  // Before it is asked: its answer may be lost, and the code held.
  await markHeld(order.id, true);

  const asked = callRetail(
    till,
    '/codes',
    TillCode,
    {
      orderId: order.id,
      code,
      subtotal: subtotalOf(order.items),
      customerId: order.buyerType === 'customer' ? order.buyerId : null,
      ...codesOf(order),
    },
    { timeoutMs: 15_000 },
  );

  return needsInternet(
    asked,
    'Купон, ваучерт интернэт хэрэгтэй: холболтоо шалгаад дахин оролдоно уу',
  ).catch(async (error: unknown) => {
    // Refused, nothing more is held than before.
    if (!mustWait(error)) await markHeld(order.id, order.codesHeld);

    throw error;
  });
};

const putOn = async (till: Till, id: string, { coupon, voucher }: TillCode) => {
  if (coupon) return setCoupon(till, id, coupon);

  if (voucher) return payWith(till, id, voucher);

  throw refused('Энэ кодыг касс таньсангүй: аппаа шинэчилнэ үү');
};

/** Uses a coupon's or a gift voucher's code on an unpaid order. */
export const useCode = (till: Till, { id, code }: z.infer<typeof CodeInput>) =>
  inTurnOf(id, async () => {
    const order = unpaid(await orderDetail(db, till.posId, id));
    const { coupon, voucher } = await askRetail(till, order, code);
    const has = codesOf(order);

    if (coupon && coupon.id === has.couponId) throw refused('Энэ купон захиалгад байна');

    if (voucher && voucher.id === has.voucherId) throw refused('Энэ ваучер захиалгад байна');

    const saved = await putOn(till, id, { coupon, voucher }).catch((error: unknown) => {
      tellLeftSoon(till, id);

      throw error;
    });

    // Less to pay than was typed, the coupon took the payments off, a voucher with them.
    if (has.voucherId && !voucherOf(saved)) tellLeftSoon(till, id);

    return saved;
  });

/** Takes the coupon off an unpaid order: anyone may use it again. */
export const dropCoupon = async (till: Till, id: string) => {
  const order = await inTurnOf(id, () => setCoupon(till, id, null));

  tellLeftSoon(till, id);

  return order;
};
