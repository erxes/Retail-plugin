import { ORPCError } from '@orpc/server';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import { FAIL_REASONS, tripStops, trips } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { Delivery, deliverOrder, shipOrder } from '#/modules/selling/deliver.ts';
import { orderErrors } from '#/modules/selling/orders.ts';
import { lockedOrder, orderWithLines } from '#/modules/selling/rows.ts';
import type { Step } from '#/modules/selling/steps.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedTrip, STOP_OPEN, stopRows, TripStop, TripWithStops, tripWithStops } from './rows.ts';
import { markSettled } from './settle.ts';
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

/** An order a trip takes: accepted and picked, or shipped once already and going out again. */
const loads = (order: Order) =>
  (order.status === 'accepted' && order.readyAt !== null) || order.status === 'shipped';

const load = writes(PERMISSIONS.tripManage)
  .route({
    summary:
      'Load a planned trip: every new order on it ships, billed and leaving stock; one going out again rides along as it is. 409 NOT_READY while an order on it is not picked',
  })
  .errors(tripErrors)
  .input(z.object({ id: Id }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    await lockTrips(tx, member.orgId);

    const trip = await lockedTrip(tx, input.id);

    await checkReach(member, trip.branchId);

    if (trip.status !== 'planned') throw errors.WRONG_STATUS();

    const stops = await tx
      .select({ orderId: tripStops.orderId })
      .from(tripStops)
      .where(and(eq(tripStops.tripId, input.id), isNull(tripStops.failedAt)))
      .orderBy(asc(tripStops.position));

    if (stops.length === 0)
      throw new ORPCError('BAD_REQUEST', { message: 'Put an order on the trip first' });

    const loading = await inTurn(stops, async ({ orderId }) => {
      await lockedOrder(tx, orderId);

      return orderWithLines(tx, orderId);
    });

    if (!loading.every(loads)) throw errors.NOT_READY();

    await inTurn(
      loading.filter((order) => order.status === 'accepted'),
      (order) => shipStop(tx, { member, afterCommit }, order),
    );
    await tx
      .update(trips)
      .set({ status: 'loaded', loadedAt: new Date() })
      .where(eq(trips.id, input.id));

    return tripWithStops(tx, input.id);
  });

/** A stop of a loaded trip the member may work: the trip's driver, or who plans trips there. */
const workedStop = async (
  tx: Tx,
  member: Step['member'] & { can: (action: string) => boolean },
  tripId: string,
  stopId: string,
) => {
  const trip = await lockedTrip(tx, tripId);

  mayDrive(member, trip);

  if (trip.driverId !== member.userId) await checkReach(member, trip.branchId);

  const [stop] = await tx
    .select({
      orderId: tripStops.orderId,
      deliveredAt: tripStops.deliveredAt,
      failedAt: tripStops.failedAt,
      backAt: tripStops.backAt,
    })
    .from(tripStops)
    .where(and(eq(tripStops.id, stopId), eq(tripStops.tripId, tripId)))
    .for('update');

  if (!stop) throw new ORPCError('NOT_FOUND', { message: 'No such stop on this trip' });

  return { trip, stop };
};

const stopOf = async (tx: Tx, stopId: string) => {
  const [stop] = await stopRows(tx).where(eq(tripStops.id, stopId));

  if (!stop) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return stop;
};

const deliver = writes(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Deliver a stop of a loaded trip: the shop pays as at a till, refused lines ride back to be counted in. A transfer is handed over unpaid; its destination receives it',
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
      const { trip, stop } = await workedStop(tx, member, id, stopId);

      if (trip.status !== 'loaded' || stop.deliveredAt || stop.failedAt)
        throw errors.WRONG_STATUS();

      const order = await lockedOrder(tx, stop.orderId);

      if (order.kind === 'transfer') {
        if (delivery.payments.length > 0 || delivery.refused.length > 0)
          throw new ORPCError('BAD_REQUEST', {
            message: 'A transfer is handed over whole and is not paid',
          });

        await tx
          .update(tripStops)
          .set({ deliveredAt: new Date(), collected: 0 })
          .where(eq(tripStops.id, stopId));

        return stopOf(tx, stopId);
      }

      await deliverOrder(tx, { member, afterCommit }, stop.orderId, delivery);

      return stopOf(tx, stopId);
    },
  );

const fail = writes(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Say a stop of a loaded trip could not be delivered, and why: the order stays billed once, its goods stay with the driver until handed on or taken back',
  })
  .errors(tripErrors)
  .input(
    z.object({
      id: Id,
      stopId: Id,
      reason: z.enum(FAIL_REASONS),
      note: z.string().trim().max(2000).default(''),
    }),
  )
  .output(TripStop)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { trip, stop } = await workedStop(tx, member, input.id, input.stopId);

    if (trip.status !== 'loaded' || stop.deliveredAt || stop.failedAt) throw errors.WRONG_STATUS();

    await tx
      .update(tripStops)
      .set({ failedAt: new Date(), failReason: input.reason, failNote: input.note })
      .where(eq(tripStops.id, input.stopId));

    return stopOf(tx, input.stopId);
  });

const takeBack = writes(PERMISSIONS.pickWork, PERMISSIONS.orderAccept, PERMISSIONS.tripManage)
  .route({
    summary:
      'Take a failed stop’s goods back into the warehouse: the keeper counts them, they wait there for another trip, still not for sale',
  })
  .errors(tripErrors)
  .input(z.object({ id: Id, stopId: Id }))
  .output(TripStop)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const trip = await lockedTrip(tx, input.id);

    await checkReach(member, trip.branchId);

    if (trip.driverId === member.userId)
      throw new ORPCError('FORBIDDEN', { message: 'A keeper takes the driver’s goods back' });

    const [stop] = await tx
      .select({ failedAt: tripStops.failedAt, backAt: tripStops.backAt })
      .from(tripStops)
      .where(and(eq(tripStops.id, input.stopId), eq(tripStops.tripId, input.id)))
      .for('update');

    if (!stop) throw new ORPCError('NOT_FOUND', { message: 'No such stop on this trip' });

    if (!stop.failedAt || stop.backAt) throw errors.WRONG_STATUS();

    await tx
      .update(tripStops)
      .set({ backAt: new Date(), backBy: member.userId })
      .where(eq(tripStops.id, input.stopId));

    return stopOf(tx, input.stopId);
  });

const finish = writes(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Finish a loaded trip once each stop is delivered, or failed and its goods taken back or sent out again. 409 NOT_DELIVERED while one is still with the driver',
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
      .where(and(eq(tripStops.tripId, input.id), STOP_OPEN))
      .limit(1);

    if (onRoad) throw errors.NOT_DELIVERED();

    await tx
      .update(trips)
      .set({ status: 'done', doneAt: new Date() })
      .where(eq(trips.id, input.id));
    await markSettled(tx, input.id, null);

    return tripWithStops(tx, input.id);
  });

export const runProcedures = { load, deliver, fail, takeBack, finish };
