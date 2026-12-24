import { QueryBoolean } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, count, eq, getTableColumns, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { DeliveryPaymentType, places } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { reachOf, reaches } from './access.ts';
import { Gate, gatesOf } from './gateRows.ts';

// Retired: whether a place has tills is whether it has a POS (`modules/pos`); a gate's warehouse.
const {
  orgId: _orgId,
  posEnabled: _posEnabled,
  parentBranchId: _parentBranchId,
  ...placeColumns
} = getTableColumns(places);

export { placeColumns };

type PlaceRow = typeof places.$inferSelect;

export const Place = createSelectSchema(places, { paymentTypes: z.array(DeliveryPaymentType) })
  .omit({ orgId: true, posEnabled: true, parentBranchId: true })
  .extend({
    name: z.string(),
    code: z.string().nullable(),
    departmentName: z.string().nullable(),
  });

/** `oldGates`: its gates still set up as branches, until `places.convertGates` makes them retail's. */
export const PlaceWithGates = Place.extend({ gates: z.array(Gate), oldGates: z.number() });

export const Id = z.string().trim().min(1).max(100);

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such place' });

/** A place's settings by its branch. */
export const placeOf = async (tx: Tx, branchId: string) => {
  const [place] = await tx.select(placeColumns).from(places).where(eq(places.branchId, branchId));

  if (!place) throw notFound();

  return place;
};

/** A place that sells or keeps goods: a warehouse or a store, not a retired gate. */
export const sellingPlaceOf = async (tx: Tx, branchId: string) => {
  const place = await placeOf(tx, branchId);

  if (place.kind === 'gate')
    throw new ORPCError('BAD_REQUEST', { message: 'Pick a warehouse or a store' });

  return place;
};

export const warehouseOf = async (tx: Tx, branchId: string) => {
  const place = await placeOf(tx, branchId);

  if (place.kind !== 'warehouse')
    throw new ORPCError('BAD_REQUEST', { message: 'Only a warehouse has gates' });

  return place;
};

/** Where a place's stock is in core: its branch and its department. */
export interface StockPlace {
  branchId: string;
  departmentId: string | null;
}

export const stockPlaceOf = async (tx: Tx, branchId: string): Promise<StockPlace> => {
  const place = await placeOf(tx, branchId);

  return { branchId: place.branchId, departmentId: place.departmentId };
};

/** Core's branches and departments, by id. */
export const unitsOf = async (orgId: string) => {
  const { data } = await core.forOrg(orgId).units.list({}).catch(passCoreError('branches'));

  return new Map(data.map((unit) => [unit.id, unit]));
};

/** Places with the names and codes core keeps for their branches and departments. */
export const named = async (
  orgId: string,
  rows: Omit<PlaceRow, 'orgId' | 'posEnabled' | 'parentBranchId'>[],
) => {
  const units = await unitsOf(orgId);

  return rows.map((row) => ({
    ...row,
    name: units.get(row.branchId)?.name ?? row.branchId,
    code: units.get(row.branchId)?.code ?? null,
    departmentName: row.departmentId ? (units.get(row.departmentId)?.name ?? null) : null,
  }));
};

/** A place with its names and its gates, archived ones last. */
export const placeWithGates = async (orgId: string, branchId: string) => {
  const { place, gates, old } = await withOrg(orgId, async (tx) => ({
    place: await placeOf(tx, branchId),
    gates: await gatesOf(tx, branchId),
    old: await tx
      .select({ count: count() })
      .from(places)
      .where(and(eq(places.kind, 'gate'), eq(places.parentBranchId, branchId))),
  }));

  const [shown] = await named(orgId, [place]);

  if (!shown) throw notFound();

  return { ...shown, gates, oldGates: old[0]?.count ?? 0 };
};

const list = reads(...Object.values(PERMISSIONS))
  .route({
    method: 'GET',
    summary:
      'List warehouses and stores with their branch and department names; `mine` keeps to the places the member works at',
  })
  .input(
    z.object({
      kind: z.enum(['warehouse', 'store']).optional(),
      mine: QueryBoolean.optional(),
    }),
  )
  .output(z.object({ items: z.array(Place) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const rows = await tx
      .select(placeColumns)
      .from(places)
      .where(input.kind ? eq(places.kind, input.kind) : ne(places.kind, 'gate'))
      .orderBy(asc(places.position), asc(places.createdAt));

    const reach = input.mine ? await reachOf(member) : null;

    return {
      items: await named(
        member.orgId,
        rows.filter((row) => reaches(reach, row.branchId)),
      ),
    };
  });

const get = reads(...Object.values(PERMISSIONS))
  .route({ method: 'GET', summary: 'Get a warehouse or store with its names and its gates' })
  .input(z.object({ branchId: Id }))
  .output(PlaceWithGates)
  .handler(async ({ input, context: { tx, member } }) => {
    await placeOf(tx, input.branchId);

    return placeWithGates(member.orgId, input.branchId);
  });

export const placeReads = { list, get };
