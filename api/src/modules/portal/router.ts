import { accountRoutes } from './account.ts';
import { shopOrderRoutes } from './orders.ts';
import { shopRoutes } from './shop.ts';
import { storeRoutes } from './stores.ts';

/** Retail's portal API (`/portal/v1`): a shop's stores, catalog, orders and account. */
export const portalRouter = {
  ...storeRoutes,
  ...shopRoutes,
  orders: shopOrderRoutes,
  ...accountRoutes,
};
