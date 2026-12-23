import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { inTurn, type Tx } from '#/db/client.ts';
import { coupons, orderLines, orders } from '#/db/schema.ts';
import type { orderWithLines } from './rows.ts';
import { vatOf } from './totals.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

export interface Cut {
  lineId: string;
  quantity: number;
}

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

const couponOff = async (tx: Tx, couponId: string | null, subtotal: number) => {
  const [coupon] = couponId
    ? await tx
        .select({ kind: coupons.kind, value: coupons.value })
        .from(coupons)
        .where(eq(coupons.id, couponId))
    : [];

  if (!coupon) return 0;

  const off =
    coupon.kind === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;

  return Math.min(off, subtotal);
};

/**
 * Sets lines to these quantities and prices the order again: each line keeps its price and its
 * share of its discount, the coupon and points come off the new subtotal.
 */
export const setQuantities = async (tx: Tx, order: Order, cuts: Cut[]) => {
  const kept = new Map(cuts.map((cut) => [cut.lineId, cut.quantity]));

  const lines = order.lines.map((line) => {
    const quantity = kept.get(line.id) ?? line.quantity;
    const gross = Math.round(quantity * line.unitPrice);

    const discount =
      line.quantity > 0
        ? Math.min(Math.round((line.discount * quantity) / line.quantity), gross)
        : 0;

    return { id: line.id, quantity, discount, amount: gross - discount };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const couponDiscount = await couponOff(tx, order.couponId, subtotal);
  const pointValue = order.pointsSpent > 0 ? order.pointsDiscount / order.pointsSpent : 0;

  const pointsSpent =
    pointValue > 0
      ? Math.min(order.pointsSpent, Math.floor((subtotal - couponDiscount) / pointValue))
      : 0;

  const total = subtotal - couponDiscount - pointsSpent * pointValue;

  await inTurn(lines, ({ id, ...line }) =>
    tx.update(orderLines).set(line).where(eq(orderLines.id, id)),
  );
  await tx
    .update(orders)
    .set({
      subtotal,
      couponDiscount,
      pointsSpent,
      pointsDiscount: pointsSpent * pointValue,
      total,
      vat: vatOf(total),
    })
    .where(eq(orders.id, order.id));
};

/** Lowers lines to what is kept of them. */
export const cutLines = async (tx: Tx, order: Order, cuts: Cut[]) => {
  for (const cut of cuts) {
    const line = order.lines.find((one) => one.id === cut.lineId);

    if (!line) throw invalid('A line is not on the order');

    if (cut.quantity > line.quantity) throw invalid('A cut keeps at most what the line has');
  }

  await setQuantities(tx, order, cuts);
};
