import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { b2bStores, zones } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { vehicleOf } from '#/modules/trips/vehicles.ts';

const { orgId: _orgId, ...columns } = getTableColumns(zones);

const storesCount = (where: string) =>
  sql`(select count(*) from ${b2bStores} store where store.zone_id = ${zones}.id and ${sql.raw(where)})`.mapWith(
    Number,
  );

const withStores = {
  ...columns,
  storesTotal: storesCount('true'),
  storesActive: storesCount(`store.status = 'active'`),
};

const FILTER_FIELDS = {
  'subject.branchId': { type: 'select', expr: zones.branchId },
  'subject.vehicleId': { type: 'select', expr: zones.vehicleId },
  'subject.managerId': { type: 'member', expr: zones.managerId },
  'subject.driverId': { type: 'member', expr: zones.driverId },
} satisfies FilterFields;

const Zone = createSelectSchema(zones)
  .omit({ orgId: true })
  .extend({ storesTotal: z.number(), storesActive: z.number() });

const OptionalId = z.string().trim().min(1).max(100).nullable().default(null);

/** Who works a zone reads it: its name, its days and its vehicle. */
const ZONE_READERS = [
  PERMISSIONS.b2bView,
  PERMISSIONS.orderSell,
  PERMISSIONS.orderAccept,
  PERMISSIONS.pickWork,
  PERMISSIONS.tripManage,
  PERMISSIONS.tripDrive,
];

const ZoneFields = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  branchId: OptionalId,
  vehicleId: OptionalId,
  managerId: OptionalId,
  driverId: OptionalId,
  deliveryDays: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .default([])
    .transform((days) => [...new Set(days)].toSorted((a, b) => a - b)),
});

const zoneErrors = {
  CODE_TAKEN: { status: 409, message: 'Another zone has this code' },
  HAS_STORES: { status: 409, message: 'Move the zone’s stores to another zone first' },
};

export const zoneOf = async (tx: Tx, id: string) => {
  const [zone] = await tx.select(withStores).from(zones).where(eq(zones.id, id));

  if (!zone) throw new ORPCError('NOT_FOUND', { message: 'No such zone' });

  return zone;
};

const codeTaken = async (tx: Tx, code: string, id?: string) => {
  const [zone] = await tx.select({ id: zones.id }).from(zones).where(eq(zones.code, code));

  return zone !== undefined && zone.id !== id;
};

const list = reads(...ZONE_READERS)
  .route({ method: 'GET', summary: 'List distribution zones by code' })
  .input(
    z.object({ filter: FilterParam.optional(), search: z.string().trim().max(100).optional() }),
  )
  .output(z.object({ items: z.array(Zone) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const items = await tx
      .select(withStores)
      .from(zones)
      .where(
        and(
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          numberOrNoteMatch(zones.code, zones.name, input.search),
        ),
      )
      .orderBy(asc(zones.code));

    return { items };
  });

const get = reads(...ZONE_READERS)
  .route({ method: 'GET', summary: 'Get one distribution zone' })
  .input(z.object({ id: z.string() }))
  .output(Zone)
  .handler(async ({ input, context: { tx } }) => zoneOf(tx, input.id));

const create = writes(PERMISSIONS.b2bManage)
  .route({
    summary:
      'Add a distribution zone, with its usual vehicle and the weekdays it gets deliveries (1 Monday … 7 Sunday)',
  })
  .errors(zoneErrors)
  .input(ZoneFields)
  .output(Zone)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (await codeTaken(tx, input.code)) throw errors.CODE_TAKEN();

    if (input.vehicleId) await vehicleOf(tx, input.vehicleId);

    const [created] = await tx
      .insert(zones)
      .values({ ...input, orgId: member.orgId })
      .returning({ id: zones.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return zoneOf(tx, created.id);
  });

const update = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Change a distribution zone' })
  .errors(zoneErrors)
  .input(ZoneFields.extend({ id: z.string() }))
  .output(Zone)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    await zoneOf(tx, id);

    if (await codeTaken(tx, fields.code, id)) throw errors.CODE_TAKEN();

    if (fields.vehicleId) await vehicleOf(tx, fields.vehicleId);

    await tx.update(zones).set(fields).where(eq(zones.id, id));

    return zoneOf(tx, id);
  });

const remove = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Delete a distribution zone with no stores' })
  .errors(zoneErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await zoneOf(tx, input.id)).storesTotal > 0) throw errors.HAS_STORES();

    await tx.delete(zones).where(eq(zones.id, input.id));

    return { id: input.id };
  });

export const zoneProcedures = { list, get, create, update, remove };
