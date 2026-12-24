import { z } from 'zod';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import type { Order } from '@/lib/types';
import { GIFT_VOUCHER } from './labels';

const VoucherInfo = z.object({ value: z.number() });

/** What a gift voucher is worth beyond what it pays here: it pays once, so the buyer should know. */
export const VoucherRest = ({ order }: { order: Order }) => {
  const { currency } = useConfig();
  const paid = order.paidAmounts.find((one) => one.type === GIFT_VOUCHER);
  const rest = (VoucherInfo.safeParse(paid?.info).data?.value ?? 0) - (paid?.amount ?? 0);

  if (rest <= 0) return null;

  return (
    <p className="text-xs text-warning-text">
      Ваучерын үлдсэн {formatMoney(rest, currency)} дахин ашиглагдахгүй
    </p>
  );
};
