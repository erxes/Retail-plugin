import { ORPCError } from '@orpc/server';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { ebarimtReceipts, ORDER_STATUSES, orders, PAYMENTS } from '#/db/schema.ts';
import { createDraft, orderErrors } from '#/modules/selling/orders.ts';
import { lockedOrder } from '#/modules/selling/rows.ts';
import { moveTo } from '#/modules/selling/steps.ts';
import { referenceOf } from '#/modules/selling/sync.ts';
import { customer, shopErrors, sourceOf, StoreId, storeOf } from './base.ts';
import { ShopOrder, ShopOrderRow, shopOrderOf, withNames } from './view.ts';

const Id = z.string().trim().min(1).max(100);

const OrderId = StoreId.extend({ id: Id });

const Receipt = createSelectSchema(ebarimtReceipts).pick({
  number: true,
  billId: true,
  billDate: true,
  totalAmount: true,
  totalVat: true,
  lottery: true,
  qrData: true,
});

const place = customer
  .route({
    method: 'POST',
    path: '/me/stores/{storeId}/orders',
    summary:
      'Place the shop’s order: a draft that holds its goods until the warehouse accepts it, delivered on the zone’s next day. Cash on delivery is credit due that day',
  })
  .errors(shopErrors)
  .input(
    StoreId.extend({
      lines: z
        .array(
          z.object({
            productId: Id,
            quantity: z.number().min(0.001).multipleOf(0.001).max(1e9),
          }),
        )
        .min(1)
        .max(500),
      payment: z.enum(PAYMENTS),
      note: z.string().trim().max(2000).default(''),
    }),
  )
  .output(ShopOrder)
  .handler(async ({ input, context: { inOrg, orgId, ...shopper } }) => {
    const placed = await inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);

      const draft = await createDraft(
        tx,
        { orgId, userId: `customer:${shopper.customerId}`, can: () => false },
        {
          kind: 'portal',
          branchId: await sourceOf(tx, store),
          toBranchId: null,
          customerId: null,
          companyId: store.companyId,
          billType: store.registerNumber ? 'company' : 'person',
          deliveryDate: null,
          payment: input.payment,
          lines: input.lines.map((line) => ({ ...line, discount: 0 })),
          couponCode: null,
          pointsSpent: 0,
          note: input.note,
        },
      );

      return shopOrderOf(tx, store.companyId, draft.id);
    });

    return withNames(orgId, placed);
  });

const list = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/orders',
    summary: 'List the store’s orders of every kind, the newest first, with when each moved on',
  })
  .input(
    StoreId.extend({
      status: z.enum(ORDER_STATUSES).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  )
  .output(z.object({ items: z.array(ShopOrderRow), nextCursor: z.number().nullable() }))
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);

      const rows = await tx
        .select({
          id: orders.id,
          number: orders.number,
          kind: orders.kind,
          status: orders.status,
          total: orders.total,
          createdAt: orders.createdAt,
          acceptedAt: orders.acceptedAt,
          readyAt: orders.readyAt,
          shippedAt: orders.shippedAt,
          deliveredAt: orders.deliveredAt,
          deliveryDate: orders.deliveryDate,
          payment: orders.payment,
        })
        .from(orders)
        .where(
          and(
            eq(orders.companyId, store.companyId),
            input.status ? eq(orders.status, input.status) : undefined,
          ),
        )
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(input.limit + 1)
        .offset(input.cursor);

      return {
        items: rows.slice(0, input.limit),
        nextCursor: rows.length > input.limit ? input.cursor + input.limit : null,
      };
    }),
  );

const get = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/orders/{id}',
    summary:
      'Get one of the store’s orders: its lines with what the warehouse cut, its gates picked, and the vehicle, driver and stop that bring it',
  })
  .input(OrderId)
  .output(ShopOrder)
  .handler(async ({ input, context: { inOrg, orgId, ...shopper } }) =>
    withNames(
      orgId,
      await inOrg(async (tx) =>
        shopOrderOf(tx, (await storeOf(tx, shopper, input.storeId)).companyId, input.id),
      ),
    ),
  );

const cancel = customer
  .route({
    method: 'POST',
    path: '/me/stores/{storeId}/orders/{id}/cancel',
    summary: 'Cancel an order the shop placed, while it is a draft: its goods are free again',
  })
  .errors(orderErrors)
  .input(OrderId)
  .output(ShopOrder)
  .handler(async ({ input, context: { inOrg, orgId, ...shopper }, errors }) => {
    const cancelled = await inOrg(async (tx) => {
      const { companyId } = await storeOf(tx, shopper, input.storeId);

      await shopOrderOf(tx, companyId, input.id);

      const { status, kind } = await lockedOrder(tx, input.id);

      if (kind !== 'portal')
        throw new ORPCError('FORBIDDEN', { message: 'The shop cancels the orders it placed' });

      if (status !== 'draft') throw errors.NOT_DRAFT();

      await moveTo(tx, orgId, { id: input.id, from: 'draft' }, 'cancelled', {
        closedAt: new Date(),
      });

      return shopOrderOf(tx, companyId, input.id);
    });

    return withNames(orgId, cancelled);
  });

const receipt = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/orders/{id}/receipt',
    summary: 'The order’s eBarimt receipt, once it shipped and PosAPI issued it: 404 before',
  })
  .input(OrderId)
  .output(Receipt)
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);
      const order = await shopOrderOf(tx, store.companyId, input.id);
      const { referenceType, referenceId } = referenceOf(order);

      const [found] = await tx
        .select({
          number: ebarimtReceipts.number,
          billId: ebarimtReceipts.billId,
          billDate: ebarimtReceipts.billDate,
          totalAmount: ebarimtReceipts.totalAmount,
          totalVat: ebarimtReceipts.totalVat,
          lottery: ebarimtReceipts.lottery,
          qrData: ebarimtReceipts.qrData,
        })
        .from(ebarimtReceipts)
        .where(
          and(
            eq(ebarimtReceipts.referenceType, referenceType),
            eq(ebarimtReceipts.referenceId, referenceId),
            eq(ebarimtReceipts.kind, 'put'),
            eq(ebarimtReceipts.status, 'success'),
            isNull(ebarimtReceipts.inactiveAt),
          ),
        )
        .orderBy(desc(ebarimtReceipts.createdAt))
        .limit(1);

      if (!found)
        throw new ORPCError('NOT_FOUND', { message: 'The order’s receipt is not issued yet' });

      return found;
    }),
  );

export const shopOrderRoutes = { place, list, get, cancel, receipt };
