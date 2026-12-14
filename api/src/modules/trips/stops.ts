import { and, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import { inTurn, type Tx } from '#/db/client.ts';
import { TRIP_OPEN, tripStops, trips } from '#/db/schema.ts';

/** Trips change one at a time in an organisation, so two planners never put an order on both. */
export const lockTrips = (tx: Tx, orgId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`retail_trips:${orgId}`}))`);

/** The open trip an order is on, and its stop; null when it is on none. */
export const openStopOf = async (tx: Tx, orderId: string) => {
  const [stop] = await tx
    .select({
      stopId: tripStops.id,
      tripId: trips.id,
      number: trips.number,
      status: trips.status,
      driverId: trips.driverId,
    })
    .from(tripStops)
    .innerJoin(trips, eq(trips.id, tripStops.tripId))
    .where(and(eq(tripStops.orderId, orderId), inArray(trips.status, [...TRIP_OPEN])));

  return stop ?? null;
};

/** Whether an order is on a trip still out: planned or on the road. */
export const onOpenTrip = (orderId: SQLWrapper) =>
  sql`exists (select 1 from ${tripStops} stop join ${trips} trip on trip.id = stop.trip_id where stop.order_id = ${orderId} and trip.status in ('planned', 'loaded'))`;

/** Whether the member drives the trip an order is on. */
export const drivesOrder = async (tx: Tx, orderId: string, userId: string) => {
  const [stop] = await tx
    .select({ id: tripStops.id })
    .from(tripStops)
    .innerJoin(trips, eq(trips.id, tripStops.tripId))
    .where(and(eq(tripStops.orderId, orderId), eq(trips.driverId, userId)));

  return stop !== undefined;
};

/** Numbers a trip's stops 1, 2, 3… in the order they are in. */
export const renumber = (tx: Tx, tripId: string) =>
  tx.execute(sql`
    update ${tripStops} as stop set position = ordered.next
    from (
      select id, row_number() over (order by position, created_at, id) as next
      from ${tripStops} where trip_id = ${tripId}
    ) as ordered
    where stop.id = ordered.id and stop.position <> ordered.next`);

/** An order cancelled while its trip is still planned leaves the trip. */
export const leavePlannedTrip = async (tx: Tx, orderId: string) => {
  const gone = await tx
    .delete(tripStops)
    .where(
      and(
        eq(tripStops.orderId, orderId),
        inArray(
          tripStops.tripId,
          tx.select({ id: trips.id }).from(trips).where(eq(trips.status, 'planned')),
        ),
      ),
    )
    .returning({ tripId: tripStops.tripId });

  await inTurn(gone, (stop) => renumber(tx, stop.tripId));
};

/** A delivered order's stop: when, and the cash its driver took. */
export const stopDelivered = (tx: Tx, orderId: string, deliveredAt: Date, collected: number) =>
  tx.update(tripStops).set({ deliveredAt, collected }).where(eq(tripStops.orderId, orderId));
