import { ORPCError } from '@orpc/server';
import { asc, eq, getTableColumns, type SQL, sql, type SQLWrapper } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  b2bStores,
  companies,
  orderLines,
  orderPayments,
  orders,
  pickLists,
  tripHandovers,
  tripStops,
  trips,
  vehicles,
} from '#/db/schema.ts';

const { orgId: _orgId, ...tripColumns } = getTableColumns(trips);

const { orgId: _stopOrg, ...stopColumns } = getTableColumns(tripStops);

const counted = (query: SQL) => sql<number>`(${query})`.mapWith(Number);

/** What an order's goods weigh: Σ quantity × each product's grams, a product without weight none. */
export const orderWeight = (orderId: SQLWrapper) =>
  counted(
    sql`select coalesce(round(sum(${orderLines.quantity} * coalesce(${orderLines.weightGrams}, 0))), 0) from ${orderLines} where ${orderLines.orderId} = ${orderId}`,
  );

/** A trip's load in grams: what its orders weigh. */
const tripLoad = (tripId: SQLWrapper) =>
  counted(
    sql`select coalesce(round(sum(line.quantity * coalesce(line.weight_grams, 0))), 0) from ${tripStops} stop join ${orderLines} line on line.order_id = stop.order_id where stop.trip_id = ${tripId}`,
  );

const tripRow = {
  ...tripColumns,
  plate: vehicles.plate,
  vehicleName: vehicles.name,
  capacityKg: vehicles.capacityKg,
  stopsCount: counted(sql`select count(*) from ${tripStops} stop where stop.trip_id = ${trips.id}`),
  readyCount: counted(
    sql`select count(*) from ${tripStops} stop join ${orders} on ${orders.id} = stop.order_id where stop.trip_id = ${trips.id} and ${orders.readyAt} is not null`,
  ),
  loadGrams: tripLoad(trips.id),
  unweighedLines: counted(
    sql`select count(*) from ${tripStops} stop join ${orderLines} line on line.order_id = stop.order_id where stop.trip_id = ${trips.id} and coalesce(line.weight_grams, 0) = 0`,
  ),
  cashTaken: counted(
    sql`select coalesce(sum(paid.amount), 0) from ${orderPayments} paid where paid.trip_id = ${trips.id} and paid.method = 'cash'`,
  ),
  cashLeft: counted(
    sql`select coalesce((select sum(paid.amount) from ${orderPayments} paid where paid.trip_id = ${trips.id} and paid.method = 'cash'), 0) - coalesce((select sum(handed.amount) from ${tripHandovers} handed where handed.trip_id = ${trips.id}), 0)`,
  ),
  packages: counted(
    sql`select coalesce(sum(list.packages), 0) from ${tripStops} stop join ${pickLists} list on list.order_id = stop.order_id where stop.trip_id = ${trips.id}`,
  ),
};

export const Trip = createSelectSchema(trips).omit({ orgId: true }).extend({
  plate: z.string(),
  vehicleName: z.string(),
  capacityKg: z.number(),
  stopsCount: z.number(),
  readyCount: z.number(),
  loadGrams: z.number(),
  /** Lines of goods with no weight in the catalog: the load is at least `loadGrams`. */
  unweighedLines: z.number(),
  /** The cash its stops took, and what of it the driver has not handed over yet. */
  cashTaken: z.number(),
  cashLeft: z.number(),
  packages: z.number(),
});

export const tripRows = (tx: Tx) =>
  tx.select(tripRow).from(trips).innerJoin(vehicles, eq(vehicles.id, trips.vehicleId));

/** A stop its trip waits for: neither delivered, nor failed and its goods back or sent out again. */
export const STOP_OPEN = sql<boolean>`(${tripStops.deliveredAt} is null and not (
  ${tripStops.failedAt} is not null and (
    ${tripStops.backAt} is not null
    or exists (select 1 from ${tripStops} later where later.order_id = ${tripStops.orderId} and later.created_at > ${tripStops.createdAt})
  )
))`;

const stopRow = {
  ...stopColumns,
  open: STOP_OPEN,
  orderNumber: orders.number,
  companyId: orders.companyId,
  companyName: companies.primaryName,
  toBranchId: orders.toBranchId,
  address: sql<
    string | null
  >`coalesce(nullif(${b2bStores.address}, ''), nullif(${companies.address}, ''))`,
  phone: companies.primaryPhone,
  payment: orders.payment,
  weightGrams: orderWeight(tripStops.orderId),
  total: orders.total,
  orderStatus: orders.status,
  ready: sql<boolean>`${orders.readyAt} is not null`,
};

const OrderRow = createSelectSchema(orders);

export const TripStop = createSelectSchema(tripStops).omit({ orgId: true }).extend({
  /** Its trip does not end before it is delivered, or its goods are back or sent out again. */
  open: z.boolean(),
  orderNumber: z.string(),
  companyId: z.string().nullable(),
  companyName: z.string().nullable(),
  toBranchId: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  payment: OrderRow.shape.payment,
  weightGrams: z.number(),
  total: z.number(),
  orderStatus: OrderRow.shape.status,
  ready: z.boolean(),
});

export const TripWithStops = Trip.extend({ stops: z.array(TripStop) });

export const stopRows = (tx: Tx) =>
  tx
    .select(stopRow)
    .from(tripStops)
    .innerJoin(orders, eq(orders.id, tripStops.orderId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .leftJoin(b2bStores, eq(b2bStores.companyId, orders.companyId));

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such trip' });

const tripOf = async (tx: Tx, id: string) => {
  const [trip] = await tripRows(tx).where(eq(trips.id, id));

  if (!trip) throw notFound();

  return trip;
};

export const tripWithStops = async (tx: Tx, id: string) => ({
  ...(await tripOf(tx, id)),
  stops: await stopRows(tx).where(eq(tripStops.tripId, id)).orderBy(asc(tripStops.position)),
});

/** The trip, locked while it changes. */
export const lockedTrip = async (tx: Tx, id: string) => {
  const [trip] = await tx
    .select({
      status: trips.status,
      branchId: trips.branchId,
      driverId: trips.driverId,
    })
    .from(trips)
    .where(eq(trips.id, id))
    .for('update');

  if (!trip) throw notFound();

  return trip;
};
