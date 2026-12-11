import type { ProductQueries, ProductSearchQueries } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

const SEARCH_LIMIT = 20;

export const productQueries: ProductQueries = {
  page: ({ search, categoryId, cursor }) =>
    orpc.products.list.queryOptions({
      input: {
        search,
        categoryId,
        status: 'active',
        cursor: cursor === undefined ? undefined : Number(cursor),
      },
    }),
  byIds: (ids) => orpc.products.byIds.queryOptions({ input: { ids } }),
  categories: orpc.productCategories.list.queryOptions({ input: {} }),
};

export const productSearchQueries: ProductSearchQueries = {
  search: (search) => orpc.products.list.queryOptions({ input: { search, limit: SEARCH_LIMIT } }),
  byIds: (ids) => orpc.products.byIds.queryOptions({ input: { ids } }),
};
