import type { ContactSearchQueries } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

const SEARCH_LIMIT = 20;

export const contactSearchQueries: ContactSearchQueries = {
  customers: ({ search, ids }) =>
    ids
      ? orpc.customers.byIds.queryOptions({ input: { ids } })
      : orpc.customers.list.queryOptions({
          input: { search, status: 'active', limit: SEARCH_LIMIT },
        }),
  companies: ({ search, ids }) =>
    ids
      ? orpc.companies.byIds.queryOptions({ input: { ids } })
      : orpc.companies.list.queryOptions({
          input: { search, status: 'active', limit: SEARCH_LIMIT },
        }),
};
