import { useConfig } from '@/hooks/useConfig';
import { toMajor } from '@/lib/money';
import type { Order } from '@/lib/types';
import { paidByType, paymentLabel } from './labels';

const PaidType = ({ label, amount }: { label: string; amount: number }) => {
  const { currency } = useConfig();

  return (
    <div className="flex w-full items-center justify-between py-1 text-sm">
      <div className="text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{toMajor(amount, currency).toLocaleString()}</div>
    </div>
  );
};

const OrderDiscount = ({ items }: { items: Order['items'] }) => {
  const discount = items.reduce((sum, item) => sum + item.discount, 0);

  if (!discount) return null;

  const gross = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity), 0);

  return (
    <>
      <PaidType label="Нийт дүн" amount={gross} />
      <PaidType label="Хөнгөлөлт" amount={discount} />
    </>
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
      <OrderDiscount items={order.items} />
    </>
  );
};
