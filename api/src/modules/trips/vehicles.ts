import { QueryBoolean } from '@erxes/core-contract';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { trips, vehicles } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(vehicles);

const Vehicle = createSelectSchema(vehicles).omit({ orgId: true });

const Id = z.string().trim().min(1).max(100);

/** A plate as Mongolia writes it, one space between its parts and in capitals: «УНА 12-34». */
const Plate = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform((plate) => plate.replaceAll(/\s+/g, ' ').toUpperCase());

const VehicleFields = z.object({
  plate: Plate,
  name: z.string().trim().max(100).default(''),
  capacityKg: z.number().int().min(1).max(100_000),
  driverId: Id.nullish().transform((id) => id ?? null),
  branchId: Id,
  active: z.boolean().default(true),
});

const vehicleErrors = {
  PLATE_TAKEN: { status: 409, message: 'Another vehicle has this plate' },
  HAS_TRIPS: { status: 409, message: 'The vehicle made trips: make it inactive instead' },
};

export const vehicleOf = async (tx: Tx, id: string) => {
  const [vehicle] = await tx.select(columns).from(vehicles).where(eq(vehicles.id, id));

  if (!vehicle) throw new ORPCError('NOT_FOUND', { message: 'No such vehicle' });

  return vehicle;
};

const plateTaken = async (tx: Tx, plate: string, id = '') => {
  const [other] = await tx
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(eq(vehicles.plate, plate), ne(vehicles.id, id)));

  return other !== undefined;
};

/** A vehicle's home is a warehouse or a store the member works at. */
const checkHome = async (tx: Tx, member: { orgId: string; userId: string }, branchId: string) => {
  await sellingPlaceOf(tx, branchId);
  await checkReach(member, branchId);
};

const list = reads(
  PERMISSIONS.tripManage,
  PERMISSIONS.tripDrive,
  PERMISSIONS.orderAccept,
  PERMISSIONS.pickWork,
  PERMISSIONS.b2bView,
)
  .route({ method: 'GET', summary: 'List delivery vehicles by plate, with their load capacity' })
  .input(z.object({ branchId: z.string().optional(), active: QueryBoolean.optional() }))
  .output(z.object({ items: z.array(Vehicle) }))
  .handler(async ({ input, context: { tx } }) => ({
    items: await tx
      .select(columns)
      .from(vehicles)
      .where(
        and(
          input.branchId ? eq(vehicles.branchId, input.branchId) : undefined,
          input.active === undefined ? undefined : eq(vehicles.active, input.active),
        ),
      )
      .orderBy(asc(vehicles.plate)),
  }));

const create = writes(PERMISSIONS.tripManage)
  .route({
    summary: 'Add a delivery vehicle: its plate, capacity, usual driver and home warehouse',
  })
  .errors(vehicleErrors)
  .input(VehicleFields)
  .output(Vehicle)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await checkHome(tx, member, input.branchId);

    const [created] = await tx
      .insert(vehicles)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .onConflictDoNothing({ target: [vehicles.orgId, vehicles.plate] })
      .returning({ id: vehicles.id });

    if (!created) throw errors.PLATE_TAKEN();

    return vehicleOf(tx, created.id);
  });

const update = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Change a delivery vehicle' })
  .errors(vehicleErrors)
  .input(VehicleFields.extend({ id: Id }))
  .output(Vehicle)
  .handler(async ({ input: { id, ...fields }, context: { tx, member }, errors }) => {
    await vehicleOf(tx, id);
    await checkHome(tx, member, fields.branchId);

    if (await plateTaken(tx, fields.plate, id)) throw errors.PLATE_TAKEN();

    await tx.update(vehicles).set(fields).where(eq(vehicles.id, id));

    return vehicleOf(tx, id);
  });

const remove = writes(PERMISSIONS.tripManage)
  .route({ summary: 'Delete a vehicle that never made a trip; zones that used it keep none' })
  .errors(vehicleErrors)
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    await vehicleOf(tx, input.id);

    const [trip] = await tx
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.vehicleId, input.id))
      .limit(1);

    if (trip) throw errors.HAS_TRIPS();

    await tx.delete(vehicles).where(eq(vehicles.id, input.id));

    return { id: input.id };
  });

export const vehicleProcedures = { list, create, update, remove };
