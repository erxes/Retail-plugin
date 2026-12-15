import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { orpc } from '@/lib/orpc';

/** Refetches the orders a device shows whenever any device on the POS changes one. */
export const useLiveOrders = () => {
  const queryClient = useQueryClient();

  // The latest change; TanStack Query keeps the stream open and opens it again when it drops.
  const { data: change } = useQuery(
    orpc.orders.watch.experimental_liveOptions({ retry: true, retryDelay: 3_000 }),
  );

  useEffect(() => {
    if (!change) return;

    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: orpc.orders.detail.queryKey({ input: { id: change.orderId } }),
      }),
      queryClient.invalidateQueries({ queryKey: orpc.orders.list.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.orders.withItems.key() }),
    ]);
  }, [change, queryClient]);
};
