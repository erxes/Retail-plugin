import { QueryBoolean } from '@erxes/core-contract';
import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { TRIP_STATUSES, trips, vehicles } from '#/db/schema.ts';
import { zoneOf } from '#/modules/b2b/zones.ts';
import { checkReach, reachOf, withinReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedTrip, Trip, tripRows, TripWithStops, tripWithStops } from './rows.ts';
import { lockTrips } from './stops.ts';
import { vehicleOf } from './vehicles.ts';

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: trips.status },
  'subject.branchId': { type: 'select', expr: trips.branchId },
  'subject.date': { type: 'date', expr: trips.date },
  'subject.vehicleId': { type: 'select', expr: trips.vehicleId },
  'subject.zoneId': { type: 'select', expr: trips.zoneId },
  'subject.driverId': { type: 'member', expr: trips.driverId },
} satisfies FilterFields;

const Id = z.string().trim().min(1).max(100);

export const tripErrors = {
  WRONG_STATUS: { status: 409, message: 'The trip is past this step' },
  ON_TRIP: { status: 409, message: 'The order is on another trip' },
  NOT_ACCEPTED: { status: 409, message: 'Only an accepted order goes on a trip' },
  NOT_READY: { status: 409, message: 'The trip loads once every order on it is picked' },
  NOT_DELIVERED: { status: 409, message: 'Deliver every stop before finishing the trip' },
};

/** A driver works the trips they drive; who plans trips works all of them. */
export const mayDrive = (
  member: Pick<PluginMember, 'can' | 'userId'>,
  trip: { driverId: string | null },
) => {
  if (!member.can(PERMISSIONS.tripManage) && trip.driverId !== member.userId)
    throw new ORPCError('FORBIDDEN', { message: 'Only the trip’s driver works it' });
};

type NewTrip = Pick<
  typeof trips.$inferInsert,
  'branchId' | 'vehicleId' | 'driverId' | 'zoneId' | 'date'
>;

/** A new planned trip on a vehicle, driven by its usual driver unless another is named. */
export const openTrip = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  trip: NewTrip,
) => {
  const vehicle = await vehicleOf(tx, trip.vehicleId);

  if (!vehicle.active)
    throw new ORPCError('BAD_REQUEST', { message: `${vehicle.plate} is not in use` });

  const [made] = await tx
    .insert(trips)
    .values({
      ...trip,
      orgId: member.orgId,
      number: await nextNumber(tx, member.orgId, 'trip'),
      driverId: trip.driverId === undefined ? vehicle.driverId : trip.driverId,
      createdBy: member.userId,
    })
    .returning({ id: trips.id });

  if (!made) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return made.id;
};

const list = reads(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    method: 'GET',
    summary:
      'List delivery trips, the latest day first, with their vehicle, stops and load. A driver sees the trips they drive',
  })
  .input(
    z.object({
      branchId: z.string().optional(),
      date: z.iso.date().optional(),
      status: z.enum(TRIP_STATUSES).optional(),
      mine: QueryBoolean.optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(Trip), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const own = input.mine === true || !member.can(PERMISSIONS.tripManage);
    const reach = own ? null : await reachOf(member);

    const rows = await tripRows(tx)
      .where(
        and(
          withinReach(reach, trips.branchId),
          input.branchId ? eq(trips.branchId, input.branchId) : undefined,
          input.date ? eq(trips.date, input.date) : undefined,
          input.status ? eq(trips.status, input.status) : undefined,
          own ? eq(trips.driverId, member.userId) : undefined,
          numberOrNoteMatch(trips.number, vehicles.plate, input.search),
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
        ),
      )
      .orderBy(desc(trips.date), asc(trips.number))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    method: 'GET',
    summary: 'Get a trip with its stops in order: each order, its shop, weight and state',
  })
  .input(z.object({ id: z.string() }))
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member } }) => {
    const trip = await tripWithStops(tx, input.id);

    mayDrive(member, trip);

    if (trip.driverId !== member.userId) await checkReach(member, trip.branchId);

    return trip;
  });

const create = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Plan a delivery trip from a warehouse on a day, on a vehicle' })
  .input(
    z.object({
      branchId: Id,
      vehicleId: Id,
      driverId: Id.nullish(),
      zoneId: Id.nullish().transform((id) => id ?? null),
      date: z.iso.date(),
    }),
  )
  .output(TripWithStops)
  .handler(async ({ input, context: { tx, member } }) => {
    await sellingPlaceOf(tx, input.branchId);
    await checkReach(member, input.branchId);

    if (input.zoneId) await zoneOf(tx, input.zoneId);

    await lockTrips(tx, member.orgId);

    return tripWithStops(tx, await openTrip(tx, member, input));
  });

const remove = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Delete a planned trip; its orders come off it, waiting for another' })
  .errors(tripErrors)
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await lockTrips(tx, member.orgId);

    const trip = await lockedTrip(tx, input.id);

    await checkReach(member, trip.branchId);

    if (trip.status !== 'planned') throw errors.WRONG_STATUS();

    await tx.delete(trips).where(eq(trips.id, input.id));

    return { id: input.id };
  });

export const tripProcedures = { list, get, create, remove };
