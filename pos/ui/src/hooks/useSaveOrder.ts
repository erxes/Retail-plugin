import { ORPCError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useState } from 'react';
import { onError } from '@/lib/onError';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { Order } from '@/lib/types';
import { forgetOrderAtom, openOrderAtom } from '@/store/order.store';
import { useOrderInput } from './useOrderInput';

/** What the cashier saved the cart for: to keep it, to pay it, or to print the buyer's bill. */
type Button = 'order' | 'pay' | 'customer';

export const useSaveOrder = (onSaved?: (order: Order, button: Button) => void) => {
  const queryClient = useQueryClient();
  const input = useOrderInput();
  const openOrder = useSetAtom(openOrderAtom);
  const forgetOrder = useSetAtom(forgetOrderAtom);
  const [button, setButton] = useState<Button>('order');

  const mutation = useMutation(
    orpc.orders.save.mutationOptions({
      onSuccess: async (order) => {
        openOrder(order);
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: order.id } }), order);
        await refreshOrders(queryClient);
        onSaved?.(order, button);
      },
      onError: (error, saved) => {
        if (!(saved.id && error instanceof ORPCError && error.code === 'NOT_FOUND')) {
          onError(error.message);

          return;
        }

        const keys = forgetOrder();

        mutation.mutate({
          ...saved,
          id: undefined,
          items: saved.items.map((item) => ({
            ...item,
            id: item.id && (keys.get(item.id) ?? item.id),
          })),
        });
      },
    }),
  );

  const save = (pressed: Button) => {
    setButton(pressed);
    mutation.mutate(input);
  };

  return { save, loading: mutation.isPending, button };
};
