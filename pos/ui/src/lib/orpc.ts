import type { QueryClient } from '@tanstack/react-query';
import { type ClientContext, type ClientLink, createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { Client } from '@retail/pos-server';
import { getDefaultStore } from 'jotai';
import { tablet } from '@/device/findTillApp';
import { workerLink } from '@/hub/workerLink';
import { sessionTokenAtom } from '@/store/session.store';
import { wordHubError } from './hubError';

const headers = (): Record<string, string> => {
  const token = getDefaultStore().get(sessionTokenAtom);

  return token ? { authorization: `Bearer ${token}` } : {};
};

const platform = tablet();

/** The way to the hub: a web worker of this page in a tablet's app, else the server the page is of. */
const way: ClientLink<ClientContext> = platform
  ? workerLink(platform, headers)
  : new RPCLink({ url: new URL('/rpc', window.location.origin), headers });

/** Every call goes this way, so what it failed of is worded for the cashier in one place. */
const link: ClientLink<ClientContext> = {
  call: (path, input, options) =>
    way.call(path, input, options).catch((error: unknown) => {
      throw wordHubError(error);
    }),
};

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
