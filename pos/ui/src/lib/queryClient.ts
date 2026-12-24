import { QueryClient } from '@tanstack/react-query';
import { getDefaultStore } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';

/**
 * The till's queries. They run without a network too: the hub is on this device, and TanStack Query
 * would hold them back until the internet returns, with the sale.
 */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { networkMode: 'always' }, mutations: { networkMode: 'always' } },
});

// The queries the stores keep in atoms are of the same client.
getDefaultStore().set(queryClientAtom, queryClient);
