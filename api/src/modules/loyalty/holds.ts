import { eq } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { posHolds } from '#/db/schema.ts';

// A coupon or a voucher a till puts on an order is held for it before retail has the order: no other
// till, order or script uses it meanwhile. The order coming ends the hold, and so does its cashier
// taking the code off, or the office voiding the voucher.

/** The coupon and the voucher on a till's order. */
export interface OnOrder {
  couponId: string | null;
  voucherId: string | null;
}

/** The order a code is asked for: by its id, or, while only a till has it, by the till's own. */
export interface AskedFor {
  orderId?: string;
  clientKey?: string;
}

const ofOrder = (clientKey: string) => eq(posHolds.clientKey, clientKey);

/** Holds a coupon or a voucher for a till's order, beside what it has. */
export const hold = (
  tx: Tx,
  till: { orgId: string; posId: string },
  clientKey: string,
  code: Pick<OnOrder, 'couponId'> | Pick<OnOrder, 'voucherId'>,
) =>
  tx
    .insert(posHolds)
    .values({ orgId: till.orgId, posId: till.posId, clientKey, ...code })
    .onConflictDoUpdate({ target: [posHolds.orgId, posHolds.clientKey], set: code });

/** The order came, or is no more: nothing is held for it. */
export const endHold = (tx: Tx, clientKey: string) => tx.delete(posHolds).where(ofOrder(clientKey));

/** Lets go of what was held for a till's order that it has on it no more. */
export const keepHeld = async (tx: Tx, clientKey: string, has: OnOrder) => {
  const [held] = await tx
    .select({ couponId: posHolds.couponId, voucherId: posHolds.voucherId })
    .from(posHolds)
    .where(ofOrder(clientKey))
    .for('update');

  if (!held) return;

  const left = {
    couponId: held.couponId === has.couponId ? held.couponId : null,
    voucherId: held.voucherId === has.voucherId ? held.voucherId : null,
  };

  if (left.couponId || left.voucherId)
    await tx.update(posHolds).set(left).where(ofOrder(clientKey));
  else await endHold(tx, clientKey);
};
