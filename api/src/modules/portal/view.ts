import { ORPCError } from '@orpc/server';
import { and, eq, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { orders, pickLists, tripStops, trips, vehicles } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { orderWithLines } from '#/modules/selling/orders.ts';
import { Order, OrderLine } from '#/modules/selling/schemas.ts';

/** An order as its shop sees it: when it moved through each step, and how it is paid. */
export const ShopOrderRow = Order.pick({
  id: true,
  number: true,
  kind: true,
  status: true,
  total: true,
  createdAt: true,
  acceptedAt: true,
  readyAt: true,
  shippedAt: true,
  deliveredAt: true,
  deliveryDate: true,
  payment: true,
});

const Trip = createSelectSchema(trips);

/** The order, its lines, where it is picked, and the truck that brings it. */
export const ShopOrder = ShopOrderRow.extend({
  lines: z.array(
    OrderLine.pick({
      id: true,
      productId: true,
      code: true,
      name: true,
      unit: true,
      packSize: true,
      quantity: true,
      requestedQuantity: true,
      unitPrice: true,
      amount: true,
    }),
  ),
  branchName: z.string().nullable(),
  gatesTotal: z.number(),
  gatesDone: z.number(),
  packages: z.number(),
  tripPlate: z.string().nullable(),
  tripVehicleName: z.string().nullable(),
  tripDriverName: z.string().nullable(),
  tripStopPosition: z.number().nullable(),
  tripLoadedAt: Trip.shape.loadedAt,
});

/** One of the store's orders, of any kind; another's is not found. */
export const shopOrderOf = async (tx: Tx, companyId: string, id: string) => {
  const [order] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.companyId, companyId)));

  if (!order) throw new ORPCError('NOT_FOUND', { message: 'No such order' });

  const lists = await tx
    .select({
      gatesTotal: sql<number>`count(*)`.mapWith(Number),
      gatesDone: sql<number>`count(*) filter (where ${pickLists.status} = 'done')`.mapWith(Number),
      packages: sql<number>`coalesce(sum(${pickLists.packages}), 0)`.mapWith(Number),
    })
    .from(pickLists)
    .where(eq(pickLists.orderId, id));

  const [trip] = await tx
    .select({
      tripPlate: vehicles.plate,
      tripVehicleName: vehicles.name,
      tripDriverId: trips.driverId,
      tripStopPosition: tripStops.position,
      tripLoadedAt: trips.loadedAt,
    })
    .from(tripStops)
    .innerJoin(trips, eq(trips.id, tripStops.tripId))
    .innerJoin(vehicles, eq(vehicles.id, trips.vehicleId))
    .where(eq(tripStops.orderId, id));

  return {
    ...(await orderWithLines(tx, id)),
    ...(lists[0] ?? { gatesTotal: 0, gatesDone: 0, packages: 0 }),
    tripPlate: trip?.tripPlate ?? null,
    tripVehicleName: trip?.tripVehicleName ?? null,
    tripDriverId: trip?.tripDriverId ?? null,
    tripStopPosition: trip?.tripStopPosition ?? null,
    tripLoadedAt: trip?.tripLoadedAt ?? null,
  };
};

type Read = Awaited<ReturnType<typeof shopOrderOf>>;

const quietly = <T>(what: string, orgId: string, read: Promise<T>) =>
  read.catch((error: unknown) => {
    logger.warn({ err: error, orgId, what }, 'core did not say; the shop sees none');

    return null;
  });

/**
 * The order with the names core keeps: its branch's, and its driver's while the plugin may read
 * members (null otherwise). Called outside the organisation's transaction.
 */
export const withNames = async (orgId: string, order: Read) => {
  const branch = await quietly(
    'branch',
    orgId,
    core.forOrg(orgId).units.get({ id: order.branchId }),
  );

  const driver = order.tripDriverId
    ? await quietly('driver', orgId, core.forOrg(orgId).users.get({ id: order.tripDriverId }))
    : null;

  return {
    ...order,
    branchName: branch?.name ?? null,
    tripDriverName:
      driver?.fullName ?? ([driver?.firstName, driver?.lastName].filter(Boolean).join(' ') || null),
  };
};
