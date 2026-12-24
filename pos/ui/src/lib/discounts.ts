import type { OrderItem } from './types';

/** What is off an order's lines: the cashier's own discount, and the coupon's. */
export const discountsOf = (items: Pick<OrderItem, 'discount' | 'couponDiscount'>[]) => {
  const coupon = items.reduce((sum, item) => sum + item.couponDiscount, 0);

  return { own: items.reduce((sum, item) => sum + item.discount, -coupon), coupon };
};
