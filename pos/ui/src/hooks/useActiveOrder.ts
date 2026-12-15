import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { orpc } from '@/lib/orpc';
import { activeOrderIdAtom } from '@/store/cart.store';

export const useActiveOrder = () => {
  const id = useAtomValue(activeOrderIdAtom);

  const { data: order, isLoading } = useQuery({
    ...orpc.orders.detail.queryOptions({ input: { id: id ?? '' } }),
    enabled: Boolean(id),
  });

  const paid = order
    ? order.cashAmount +
      order.mobileAmount +
      order.paidAmounts.reduce((sum, one) => sum + one.amount, 0)
    : 0;

  const unpaid = (order?.totalAmount ?? 0) - paid;

  return { order, isLoading, paid, unpaid, paidUp: Boolean(order) && unpaid <= 0 };
};
