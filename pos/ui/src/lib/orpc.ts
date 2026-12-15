import type { QueryClient } from '@tanstack/react-query';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { Client } from '@retail/pos-server';
import { getDefaultStore } from 'jotai';
import { sessionTokenAtom } from '@/store/session.store';

const link = new RPCLink({
  url: new URL('/rpc', window.location.origin),
  headers: (): Record<string, string> => {
    const token = getDefaultStore().get(sessionTokenAtom);

    return token ? { authorization: `Bearer ${token}` } : {};
  },
});

/** The hub, typed from pos/server/src/router.ts. */
const hub: Client = createORPCClient(link);

/** TanStack Query options per procedure: `useQuery(orpc.configs.list.queryOptions())`. */
export const orpc = createTanstackQueryUtils(hub);

/**
 * Refetches the orders a page shows. Not `orpc.orders.key()`: that takes in the live `watch`
 * stream, whose refetch never settles.
 */
export const refreshOrders = (queryClient: QueryClient) =>
  Promise.all(
    [
      orpc.orders.detail.key(),
      orpc.orders.list.key(),
      orpc.orders.withItems.key(),
      // A paid order takes its goods off the stock the hub keeps.
      orpc.remainders.list.key(),
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
