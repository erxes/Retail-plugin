import { ORPCError } from '@orpc/server';
import type { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { couponByCode, type CouponRefusal, whyNotCoupon } from '#/modules/loyalty/coupons.ts';
import { hold, keepHeld } from '#/modules/loyalty/holds.ts';
import { voucherByCode, type VoucherRefusal, whyNotVoucher } from '#/modules/loyalty/vouchers.ts';
import type { PosRef } from '../tokens.ts';
import { TillCode } from './contract.ts';
import type { TillCodesLeft, TillCodeUse } from './schemas.ts';

// A code the cashier types or scans for a buyer: a coupon's or a gift voucher's, which nobody at the
// till has to tell apart. One that may be used is held for the till's order (`loyalty/holds.ts`), so
// the till sells with it from then on, offline too. Why one may not is in the cashier's words.

const refused = (message: string) => new ORPCError('BAD_REQUEST', { message });

const tugrik = (minor: number) => `${(minor / 100).toLocaleString('en-US')}₮`;

const COUPON_WORDS: Record<CouponRefusal, (coupon: { minTotal: number }) => string> = {
  early: () => 'Энэ купон хараахан эхлээгүй байна',
  over: () => 'Энэ купоны хугацаа дууссан байна',
  minimum: ({ minTotal }) => `Энэ купон ${tugrik(minTotal)}-өөс дээш захиалгад үйлчилнэ`,
  used: () => 'Энэ купоны ашиглах тоо дууссан байна',
};

const VOUCHER_WORDS: Record<VoucherRefusal, string> = {
  expired: 'Энэ ваучерын хугацаа дууссан байна',
  others:
    'Энэ ваучер өөр хүний нэр дээр байна: захиалгад тэр хэрэглэгчийг сонгоод дахин оруулна уу',
  spent: 'Энэ ваучерыг ашигласан байна',
};

/** The coupon or the voucher a code is, held for the till's order beside what it has. */
export const useCode = (
  till: PosRef,
  { orderId, code, subtotal, customerId, ...has }: z.infer<typeof TillCodeUse>,
) =>
  withOrg(till.orgId, async (tx) => {
    // What an answer that was lost left held is not on the order.
    await keepHeld(tx, orderId, has);

    const coupon = await couponByCode(tx, code);

    if (coupon) {
      if (has.couponId && has.couponId !== coupon.id)
        throw refused('Энэ захиалгад өөр купон байна: эхлээд түүнийг авна уу');

      const why = await whyNotCoupon(tx, coupon, { subtotal, clientKey: orderId });

      if (why) throw refused(COUPON_WORDS[why](coupon));

      await hold(tx, till, orderId, { couponId: coupon.id });

      return TillCode.parse({ coupon, voucher: null });
    }

    const voucher = await voucherByCode(tx, code);

    if (!voucher) throw refused('Ийм купон, ваучер алга: кодоо шалгаад дахин оруулна уу');

    if (has.voucherId && has.voucherId !== voucher.id)
      throw refused('Нэг захиалгад нэг ваучер ашиглана');

    const why = await whyNotVoucher(tx, voucher, { customerId, clientKey: orderId });

    if (why) throw refused(VOUCHER_WORDS[why]);

    await hold(tx, till, orderId, { voucherId: voucher.id });

    return TillCode.parse({ coupon: null, voucher });
  });

/** The cashier took a code off the order, or deleted it: what it has no more is free again. */
export const leaveCodes = ({ orgId }: PosRef, { orderId, ...has }: z.infer<typeof TillCodesLeft>) =>
  withOrg(orgId, async (tx) => {
    await keepHeld(tx, orderId, has);

    return { ok: true };
  });
