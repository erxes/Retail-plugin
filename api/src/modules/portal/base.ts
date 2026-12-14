import type { PortalRequest } from '@erxes/plugin-sdk/portal';
import { ORPCError, os } from '@orpc/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { type Tx, withOrg } from '#/db/client.ts';
import { b2bAccess, b2bStores, companies, places, zones } from '#/db/schema.ts';
import { nextDelivery } from '#/modules/selling/delivery.ts';

const base = os.$context<{ call: PortalRequest }>();

/**
 * A customer signed in to the portal. Handlers work in `inOrg`, the organisation's
 * transaction, and call core outside it.
 */
export const customer = base.use(
  base.middleware(({ context: { call }, next }) => {
    if (!call.customer) throw new ORPCError('UNAUTHORIZED', { message: 'Sign in to this portal' });

    return next({
      context: {
        orgId: call.orgId,
        portalId: call.portalId,
        customerId: call.customer.customerId,
        inOrg: <T>(work: (tx: Tx) => Promise<T>) => withOrg(call.orgId, work),
      },
    });
  }),
);

export interface Shopper {
  portalId: string;
  customerId: string;
}

const B2bStore = createSelectSchema(b2bStores);

export const Store = z.object({
  id: z.string(),
  companyId: z.string(),
  name: z.string(),
  address: z.string(),
  status: B2bStore.shape.status,
  role: createSelectSchema(b2bAccess).shape.role,
  zoneId: z.string().nullable(),
  zoneName: z.string().nullable(),
  creditLimit: z.number(),
  creditDays: z.number(),
  alcoholLicensed: z.boolean(),
  nextDeliveryDate: z.iso.date(),
  orderBy: z.date(),
});

const storeRow = {
  id: b2bStores.id,
  companyId: b2bStores.companyId,
  name: companies.primaryName,
  registerNumber: companies.registerNumber,
  address: sql<string>`coalesce(nullif(${b2bStores.address}, ''), ${companies.address})`,
  status: b2bStores.status,
  role: b2bAccess.role,
  zoneId: b2bStores.zoneId,
  zoneName: zones.name,
  zoneBranchId: zones.branchId,
  deliveryDays: zones.deliveryDays,
  creditLimit: b2bStores.creditLimit,
  creditDays: b2bStores.creditDays,
  alcoholLicensed: b2bStores.alcoholLicensed,
};

/** The stores the shopper's B2B access names on this portal, or the one asked for. */
export const storesOf = (tx: Tx, shopper: Shopper, storeId?: string) =>
  tx
    .select(storeRow)
    .from(b2bAccess)
    .innerJoin(b2bStores, eq(b2bStores.id, b2bAccess.storeId))
    .innerJoin(companies, eq(companies.id, b2bStores.companyId))
    .leftJoin(zones, eq(zones.id, b2bStores.zoneId))
    .where(
      and(
        eq(b2bAccess.portalId, shopper.portalId),
        eq(b2bAccess.customerId, shopper.customerId),
        storeId ? eq(b2bAccess.storeId, storeId) : undefined,
      ),
    )
    .orderBy(asc(companies.primaryName), asc(b2bStores.id));

type StoreRow = Awaited<ReturnType<typeof storesOf>>[number];

/** A store as the shop sees it: when its zone delivers next and the moment it orders by. */
export const withDelivery = (store: StoreRow) => ({
  ...store,
  ...nextDelivery(store.deliveryDays ?? []),
});

/** One of the shopper's stores; any other store is not found. */
export const storeOf = async (tx: Tx, shopper: Shopper, storeId: string) => {
  const [store] = await storesOf(tx, shopper, storeId);

  if (!store) throw new ORPCError('NOT_FOUND', { message: 'No such store' });

  return withDelivery(store);
};

export const shopErrors = {
  NO_WAREHOUSE: {
    status: 409,
    message: 'No warehouse takes this shop’s orders through the portal',
  },
};

/**
 * Where a shop's goods leave from: its zone's warehouse, when that runs the shop portal; a shop
 * whose zone names none orders from the first place that runs it.
 */
export const sourceOf = async (tx: Tx, store: Pick<StoreRow, 'zoneBranchId'>) => {
  const open = await tx
    .select({ branchId: places.branchId })
    .from(places)
    .where(eq(places.portalEnabled, true))
    .orderBy(asc(places.position), asc(places.createdAt));

  const source = store.zoneBranchId
    ? open.find((place) => place.branchId === store.zoneBranchId)
    : open[0];

  if (!source) throw new ORPCError('NO_WAREHOUSE', shopErrors.NO_WAREHOUSE);

  return source.branchId;
};

export const StoreId = z.object({ storeId: z.string().trim().min(1).max(100) });
