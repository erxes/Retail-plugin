import type { TillCoupon } from '#/db/till.ts';

/** What a coupon takes off an order that comes to `subtotal`: never more than there is. */
export const couponOff = ({ kind, value }: Pick<TillCoupon, 'kind' | 'value'>, subtotal: number) =>
  Math.min(kind === 'percent' ? Math.round((subtotal * value) / 100) : value, subtotal);
