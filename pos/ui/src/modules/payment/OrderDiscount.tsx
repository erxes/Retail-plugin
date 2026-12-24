import { IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { discountsOf } from '@/lib/discounts';
import { formatMoney } from '@/lib/money';
import { onError } from '@/lib/onError';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { Order } from '@/lib/types';

/** The coupon on an unpaid order and what it takes off, with the way to take it off again. */
const OrderCoupon = ({ order, coupon }: { order: Order; coupon: NonNullable<Order['coupon']> }) => {
  const queryClient = useQueryClient();
  const { currency } = useConfig();

  const drop = useMutation(
    orpc.orders.dropCoupon.mutationOptions({
      onSuccess: (saved) => {
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: saved.id } }), saved);
      },
      onError: ({ message }) => onError(message),
      onSettled: () => refreshOrders(queryClient),
    }),
  );

  const off = discountsOf(order.items).coupon;

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 text-muted-foreground">
        <span className="block truncate">Купон {coupon.code}</span>
        {off === 0 && (
          <span className="block text-xs">
            {formatMoney(coupon.minTotal, currency)}-өөс дээш захиалгад үйлчилнэ
          </span>
        )}
      </span>
      <span className="flex flex-none items-center gap-1 tabular-nums">
        −{formatMoney(off, currency)}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Купоныг авах"
          className="-mr-2"
          disabled={drop.isPending}
          onClick={() => drop.mutate({ id: order.id })}
        >
          {drop.isPending ? <Spinner size="sm" /> : <IconX />}
        </Button>
      </span>
    </div>
  );
};

const Row = ({ label, amount }: { label: string; amount: string }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-muted-foreground">{label}</span>
    <span className="tabular-nums">{amount}</span>
  </div>
);

/** How the order comes to its total: what its goods cost and what is off them, once anything is. */
export const OrderDiscount = ({ order }: { order: Order }) => {
  const { currency } = useConfig();
  const { items, coupon } = order;
  const { own } = discountsOf(items);

  if (!own && !coupon) return null;

  const gross = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity), 0);

  return (
    <div className="flex flex-col gap-1 text-sm font-medium">
      <Row label="Барааны дүн" amount={formatMoney(gross, currency)} />
      {own > 0 && <Row label="Хөнгөлөлт" amount={`−${formatMoney(own, currency)}`} />}
      {coupon && <OrderCoupon order={order} coupon={coupon} />}
    </div>
  );
};
