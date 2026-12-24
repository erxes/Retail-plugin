import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { orpc } from '@/lib/orpc';
import type { Order } from '@/lib/types';
import { activeOrderIdAtom } from '@/store/cart.store';

/** What an order has been paid so far, every way of paying together. */
export const paidOf = ({ cashAmount, mobileAmount, paidAmounts }: Order) =>
  paidAmounts.reduce((sum, one) => sum + one.amount, cashAmount + mobileAmount);

export const useActiveOrder = () => {
  const id = useAtomValue(activeOrderIdAtom);

  const { data: order, isLoading } = useQuery({
    ...orpc.orders.detail.queryOptions({ input: { id: id ?? '' } }),
    enabled: Boolean(id),
  });

  const paid = order ? paidOf(order) : 0;

  const unpaid = (order?.totalAmount ?? 0) - paid;

  return { order, isLoading, paid, unpaid, paidUp: Boolean(order) && unpaid <= 0 };
};
