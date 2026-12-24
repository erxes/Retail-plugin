import { useConfig } from '@/hooks/useConfig';
import { toMajor } from '@/lib/money';
import type { Order } from '@/lib/types';
import { paidByType, paymentLabel } from './labels';
import { VoucherRest } from './VoucherRest';

const PaidType = ({ label, amount }: { label: string; amount: number }) => {
  const { currency } = useConfig();

  return (
    <div className="flex w-full items-center justify-between py-1 text-sm">
      <div className="text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{toMajor(amount, currency).toLocaleString()}</div>
    </div>
  );
};

export const PaidTypes = ({ order }: { order: Order }) => {
  const { config } = useConfig();

  return (
    <>
      <p className="block pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Төлбөрийн төрөл
      </p>
      {order.cashAmount > 0 && <PaidType label="Бэлнээр" amount={order.cashAmount} />}
      {order.mobileAmount > 0 && <PaidType label="Цахимаар" amount={order.mobileAmount} />}
      {paidByType(order.paidAmounts).map(
        ({ type, amount }) =>
          amount > 0 && <PaidType key={type} label={paymentLabel(config, type)} amount={amount} />,
      )}
      <VoucherRest order={order} />
    </>
  );
};
