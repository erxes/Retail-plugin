import { ORPCError } from '@orpc/server';
import { and, asc, eq, isNotNull, max } from 'drizzle-orm';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import { orders, tripStops } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedTrip, TripWithStops, tripWithStops } from './rows.ts';
import { lockTrips, openStopOf, renumber } from './stops.ts';
import { tripErrors } from './trips.ts';

const Id = z.string().trim().min(1).max(100);

type Errors = { [K in keyof typeof tripErrors]: () => Error };

/** The trip, locked with every other trip of the organisation, while it is still planned. */
const plannedTrip = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  id: string,
  errors: Errors,
) => {
  await lockTrips(tx, member.orgId);

  const trip = await lockedTrip(tx, id);

  await checkReach(member, trip.branchId);

  if (trip.status !== 'planned') throw errors.WRONG_STATUS();

  return trip;
};

/** Whether a shipped order's last delivery failed: it goes out again on another trip. */
const goesOutAgain = async (tx: Tx, orderId: string) =>
  (
    await tx
      .select({ id: tripStops.id })
      .from(tripStops)
      .where(and(eq(tripStops.orderId, orderId), isNotNull(tripStops.failedAt)))
      .limit(1)
  ).length > 0;

/**
 * An order a trip can take: accepted, or shipped once and failed to deliver; leaving from the
 * trip's warehouse, on no other trip.
 */
const takesOrder = async (
  tx: Tx,
  trip: { id: string; branchId: string },
  orderId: string,
  errors: Errors,
) => {
  const [order] = await tx
    .select({ number: orders.number, status: orders.status, branchId: orders.branchId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .for('update');

  if (!order) throw new ORPCError('NOT_FOUND', { message: 'No such order' });

  const stop = await openStopOf(tx, orderId);

  if (stop?.tripId === trip.id) return false;

  if (stop) throw errors.ON_TRIP();

  const again = order.status === 'shipped' && (await goesOutAgain(tx, orderId));

  if (order.status !== 'accepted' && !again) throw errors.NOT_ACCEPTED();

  if (order.branchId !== trip.branchId)
    throw new ORPCError('BAD_REQUEST', {
      message: `${order.number} leaves from another warehouse`,
    });

  return true;
};

/** Puts orders at the end of a trip's route, in the order given. */
export const appendStops = async (tx: Tx, orgId: string, tripId: string, orderIds: string[]) => {
  if (orderIds.length === 0) return;

  const [last] = await tx
    .select({ position: max(tripStops.position) })
    .from(tripStops)
    .where(eq(tripStops.tripId, tripId));

  const from = (last?.position ?? 0) + 1;

  await tx
    .insert(tripStops)
    .values(orderIds.map((orderId, index) => ({ orgId, tripId, orderId, position: from + index })));
};

const addOrders = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Put accepted orders on a planned trip, at the end of its route' })
  .errors(tripErrors)
  .input(z.object({ id: Id, orderIds: z.array(Id).min(1).max(200) }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const trip = await plannedTrip(tx, member, input.id, errors);
    const ids = [...new Set(input.orderIds)];

    const taken = await inTurn(ids, (orderId) =>
      takesOrder(tx, { id: input.id, branchId: trip.branchId }, orderId, errors),
    );

    await appendStops(
      tx,
      member.orgId,
      input.id,
      ids.filter((_, index) => taken[index]),
    );

    return tripWithStops(tx, input.id);
  });

const removeOrder = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Take an order off a planned trip; the stops after it move up' })
  .errors(tripErrors)
  .input(z.object({ id: Id, orderId: Id }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await plannedTrip(tx, member, input.id, errors);

    const [gone] = await tx
      .delete(tripStops)
      .where(and(eq(tripStops.tripId, input.id), eq(tripStops.orderId, input.orderId)))
      .returning({ id: tripStops.id });

    if (!gone) throw new ORPCError('NOT_FOUND', { message: 'The order is not on this trip' });

    await renumber(tx, input.id);

    return tripWithStops(tx, input.id);
  });

const moveStop = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Move a stop of a planned trip to another place on its route, from 1' })
  .errors(tripErrors)
  .input(z.object({ id: Id, stopId: Id, position: z.number().int().min(1).max(1000) }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await plannedTrip(tx, member, input.id, errors);

    const stops = await tx
      .select({ id: tripStops.id, position: tripStops.position })
      .from(tripStops)
      .where(eq(tripStops.tripId, input.id))
      .orderBy(asc(tripStops.position), asc(tripStops.createdAt));

    const moving = stops.find((stop) => stop.id === input.stopId);

    if (!moving) throw new ORPCError('NOT_FOUND', { message: 'No such stop on this trip' });

    const others = stops.filter((stop) => stop !== moving);
    const at = Math.min(input.position, stops.length) - 1;
    const route = [...others.slice(0, at), moving, ...others.slice(at)];

    await inTurn(
      route.filter((stop, index) => stop.position !== index + 1),
      (stop) =>
        tx
          .update(tripStops)
          .set({ position: route.indexOf(stop) + 1 })
          .where(eq(tripStops.id, stop.id)),
    );

    return tripWithStops(tx, input.id);
  });

export const planProcedures = { addOrders, removeOrder, moveStop };
