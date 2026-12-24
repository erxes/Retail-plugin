import { GIFT_VOUCHER, PaidAmount } from '@retail/api/pos-client';
import { z } from 'zod';
import type { OrderDetail } from '#/orders/queries.ts';
import { Amount } from '#/orders/shapes.ts';

/** A gift voucher as the payment it makes on an order. */
const VoucherPaid = PaidAmount.extend({
  type: z.literal(GIFT_VOUCHER),
  info: z.object({
    voucherId: z.string(),
    code: z.string(),
    /** What it is worth: more than it paid is gone, as it pays once. */
    value: Amount,
  }),
});

export type VoucherPaid = z.infer<typeof VoucherPaid>;

/** The gift voucher that pays a part of the order, if one does. */
export const voucherOf = ({ paidAmounts }: Pick<OrderDetail, 'paidAmounts'>) =>
  VoucherPaid.safeParse(paidAmounts.find((paid) => paid.type === GIFT_VOUCHER)).data;
