import { z } from 'zod';
import { customer, Store, StoreId, storeOf, storesOf, withDelivery } from './base.ts';

const stores = customer
  .route({
    method: 'GET',
    path: '/me/stores',
    summary:
      'List the B2B stores you may order for, owner or staff: their zone, credit and next delivery with its cut-off',
  })
  .input(
    z.object({
      cursor: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(Store), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { inOrg, ...shopper } }) => {
    const rows = await inOrg((tx) =>
      storesOf(tx, shopper)
        .offset(input.cursor)
        .limit(input.limit + 1),
    );

    return {
      items: rows.slice(0, input.limit).map(withDelivery),
      nextCursor: rows.length > input.limit ? input.cursor + input.limit : null,
    };
  });

const store = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}',
    summary: 'Get a B2B store you may order for',
  })
  .input(StoreId)
  .output(Store)
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg((tx) => storeOf(tx, shopper, input.storeId)),
  );

export const storeRoutes = { stores, store };
