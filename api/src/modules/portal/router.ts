import type { PortalRequest } from '@erxes/plugin-sdk/portal';
import { ORPCError, os } from '@orpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { b2bAccess, b2bStores } from '#/db/schema.ts';

const base = os.$context<{ call: PortalRequest }>();

const customer = base.use(
  base.middleware(({ context: { call }, next }) => {
    if (!call.customer) throw new ORPCError('UNAUTHORIZED', { message: 'Sign in to this portal' });
    const customerId = call.customer.customerId;

    return withOrg(call.orgId, async (tx) => next({ context: { tx, customerId } }));
  }),
);

const Store = createSelectSchema(b2bStores)
  .pick({
    id: true,
    companyId: true,
    address: true,
    status: true,
  })
  .extend({ role: createSelectSchema(b2bAccess).shape.role });

const columns = {
  id: b2bStores.id,
  companyId: b2bStores.companyId,
  address: b2bStores.address,
  status: b2bStores.status,
  role: b2bAccess.role,
};

const stores = customer
  .route({ method: 'GET', path: '/me/stores', summary: 'List the B2B stores you may access' })
  .input(
    z.object({
      cursor: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(Store), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, customerId, call } }) => {
    const rows = await tx
      .select(columns)
      .from(b2bAccess)
      .innerJoin(b2bStores, eq(b2bStores.id, b2bAccess.storeId))
      .where(and(eq(b2bAccess.portalId, call.portalId), eq(b2bAccess.customerId, customerId)))
      .orderBy(asc(b2bStores.id))
      .offset(input.cursor)
      .limit(input.limit + 1);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? input.cursor + input.limit : null,
    };
  });

const store = customer
  .route({ method: 'GET', path: '/me/stores/{id}', summary: 'Get a B2B store you may access' })
  .input(z.object({ id: z.string().min(1).max(100) }))
  .output(Store)
  .handler(async ({ input, context: { tx, customerId, call } }) => {
    const [found] = await tx
      .select(columns)
      .from(b2bAccess)
      .innerJoin(b2bStores, eq(b2bStores.id, b2bAccess.storeId))
      .where(
        and(
          eq(b2bAccess.portalId, call.portalId),
          eq(b2bAccess.customerId, customerId),
          eq(b2bAccess.storeId, input.id),
        ),
      );

    if (!found) throw new ORPCError('NOT_FOUND', { message: 'No such store' });

    return found;
  });

export const portalRouter = { stores, store };
