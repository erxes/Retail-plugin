import { ORPCError } from '@orpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import { orders, tripStops, trips } from '#/db/schema.ts';
import { Delivery, deliverOrder, shipOrder } from '#/modules/selling/deliver.ts';
import { orderErrors } from '#/modules/selling/orders.ts';
import { lockedOrder, orderWithLines } from '#/modules/selling/rows.ts';
import type { Step } from '#/modules/selling/steps.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedTrip, stopRows, TripStop, TripWithStops, tripWithStops } from './rows.ts';
import { lockTrips } from './stops.ts';
import { mayDrive, tripErrors } from './trips.ts';

const Id = z.string().trim().min(1).max(100);

type Order = Awaited<ReturnType<typeof orderWithLines>>;

/** Ships one order of a trip; what refuses it says which order it was. */
const shipStop = async (tx: Tx, step: Step, order: Order) => {
  try {
    return await shipOrder(tx, step, order);
  } catch (error) {
    if (!(error instanceof ORPCError)) throw error;

    throw new ORPCError(error.code, {
      status: error.status,
      message: `${order.number}: ${error.message}`,
      data: error.data,
      cause: error,
    });
  }
};

const load = writes(PERMISSIONS.tripManage)
  .route({
    summary:
      'Load a planned trip: every order on it ships, billed and leaving stock. 409 NOT_READY while an order on it is not picked',
  })
  .errors(tripErrors)
  .input(z.object({ id: Id }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    await lockTrips(tx, member.orgId);

    if ((await lockedTrip(tx, input.id)).status !== 'planned') throw errors.WRONG_STATUS();

    const stops = await tx
      .select({ orderId: tripStops.orderId })
      .from(tripStops)
      .where(eq(tripStops.tripId, input.id))
      .orderBy(asc(tripStops.position));

    if (stops.length === 0)
      throw new ORPCError('BAD_REQUEST', { message: 'Put an order on the trip first' });

    const loading = await inTurn(stops, async ({ orderId }) => {
      await lockedOrder(tx, orderId);

      return orderWithLines(tx, orderId);
    });

    if (loading.some((order) => order.status !== 'accepted' || !order.readyAt))
      throw errors.NOT_READY();

    await inTurn(loading, (order) => shipStop(tx, { member, afterCommit }, order));
    await tx
      .update(trips)
      .set({ status: 'loaded', loadedAt: new Date() })
      .where(eq(trips.id, input.id));

    return tripWithStops(tx, input.id);
  });

const deliver = writes(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Deliver a stop of a loaded trip: the cash taken pays the shop’s debt back, refused lines come back to stock. A shop that takes nothing refuses every line',
  })
  .errors({ ...orderErrors, ...tripErrors })
  .input(Delivery.extend({ id: Id, stopId: Id }))
  .output(TripStop)
  .handler(
    async ({
      input: { id, stopId, ...delivery },
      context: { tx, member, afterCommit },
      errors,
    }) => {
      const trip = await lockedTrip(tx, id);

      mayDrive(member, trip);

      if (trip.status !== 'loaded') throw errors.WRONG_STATUS();

      const [stop] = await tx
        .select({ orderId: tripStops.orderId })
        .from(tripStops)
        .where(and(eq(tripStops.id, stopId), eq(tripStops.tripId, id)));

      if (!stop) throw new ORPCError('NOT_FOUND', { message: 'No such stop on this trip' });

      await deliverOrder(tx, { member, afterCommit }, stop.orderId, delivery);

      const [delivered] = await stopRows(tx).where(eq(tripStops.id, stopId));

      if (!delivered) throw new ORPCError('INTERNAL_SERVER_ERROR');

      return delivered;
    },
  );

const finish = writes(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Finish a loaded trip once each of its orders is delivered. 409 NOT_DELIVERED while one is still on the road',
  })
  .errors(tripErrors)
  .input(z.object({ id: Id }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const trip = await lockedTrip(tx, input.id);

    mayDrive(member, trip);

    if (trip.status !== 'loaded') throw errors.WRONG_STATUS();

    const [onRoad] = await tx
      .select({ id: tripStops.id })
      .from(tripStops)
      .innerJoin(orders, eq(orders.id, tripStops.orderId))
      .where(and(eq(tripStops.tripId, input.id), eq(orders.status, 'shipped')))
      .limit(1);

    if (onRoad) throw errors.NOT_DELIVERED();

    await tx
      .update(trips)
      .set({ status: 'done', doneAt: new Date() })
      .where(eq(trips.id, input.id));

    return tripWithStops(tx, input.id);
  });

export const runProcedures = { load, deliver, finish };
