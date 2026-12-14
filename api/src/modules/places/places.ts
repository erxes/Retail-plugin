import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { asc, count, eq, getTableColumns, or } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { PLACE_KINDS, places } from '#/db/schema.ts';
import { callsCore, reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(places);

type PlaceRow = Omit<typeof places.$inferSelect, 'orgId'>;

export const Place = createSelectSchema(places)
  .omit({ orgId: true })
  .extend({ name: z.string(), code: z.string().nullable() });

const PlaceWithGates = Place.extend({ gates: z.array(Place) });

const Id = z.string().trim().min(1).max(100);

const Name = z.string().trim().min(1).max(200);

const Code = z.string().trim().min(1).max(50).optional();

const GateInput = z.object({ name: Name, code: Code, keeperId: Id.optional() });

const placeErrors = {
  PLACE_TAKEN: { status: 409, message: 'This branch is a place already' },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such place' });

export const placeOf = async (tx: Tx, branchId: string) => {
  const [place] = await tx.select(columns).from(places).where(eq(places.branchId, branchId));

  if (!place) throw notFound();

  return place;
};

export const warehouseOf = async (tx: Tx, branchId: string) => {
  const place = await placeOf(tx, branchId);

  if (place.kind !== 'warehouse')
    throw new ORPCError('BAD_REQUEST', { message: 'Only a warehouse has gates' });

  return place;
};

export const placesUnder = (tx: Tx, branchId: string) =>
  tx
    .select(columns)
    .from(places)
    .where(eq(places.parentBranchId, branchId))
    .orderBy(asc(places.position), asc(places.createdAt));

const branchesOf = async (orgId: string) => {
  const { data } = await core
    .forOrg(orgId)
    .units.list({ kind: 'branch' })
    .catch(passCoreError('branches'));

  return new Map(data.map((unit) => [unit.id, unit]));
};

/** Places with the names and codes core keeps for their branches. */
export const named = async (orgId: string, rows: PlaceRow[]) => {
  const branches = await branchesOf(orgId);

  return rows.map((row) => ({
    ...row,
    name: branches.get(row.branchId)?.name ?? row.branchId,
    code: branches.get(row.branchId)?.code ?? null,
  }));
};

const placeWithGates = async (orgId: string, branchId: string) => {
  const rows = await withOrg(orgId, (tx) =>
    tx
      .select(columns)
      .from(places)
      .where(or(eq(places.branchId, branchId), eq(places.parentBranchId, branchId)))
      .orderBy(asc(places.position), asc(places.createdAt)),
  );

  const [place, ...gates] = (await named(orgId, rows)).toSorted(
    (a, b) => Number(a.branchId !== branchId) - Number(b.branchId !== branchId),
  );

  if (!place) throw notFound();

  return { ...place, gates };
};

const list = reads(...Object.values(PERMISSIONS))
  .route({ method: 'GET', summary: 'List warehouses, stores and gates, with their branch names' })
  .input(z.object({ kind: z.enum(PLACE_KINDS).optional() }))
  .output(z.object({ items: z.array(Place) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const rows = await tx
      .select(columns)
      .from(places)
      .where(input.kind ? eq(places.kind, input.kind) : undefined)
      .orderBy(asc(places.position), asc(places.createdAt));

    return { items: await named(member.orgId, rows) };
  });

const newBranch = (orgId: string, unit: z.infer<typeof GateInput>, parentId?: string) =>
  core
    .forOrg(orgId)
    .units.create({ kind: 'branch', name: unit.name, code: unit.code, parentId })
    .catch(passCoreError('branches'));

const OpenInput = z
  .object({
    kind: z.enum(['warehouse', 'store']),
    name: Name.optional(),
    code: Code,
    branchId: Id.optional(),
    gates: z.array(GateInput).max(50).default([]),
    posEnabled: z.boolean().default(false),
    portalEnabled: z.boolean().default(false),
    sourceBranchId: Id.nullish().transform((id) => id ?? null),
  })
  .refine((place) => place.branchId ?? place.name, {
    message: 'Name the new branch, or take an existing one',
    path: ['name'],
  })
  .refine((place) => place.kind === 'warehouse' || place.gates.length === 0, {
    message: 'Only a warehouse has gates',
    path: ['gates'],
  });

const open = callsCore(PERMISSIONS.placeManage)
  .route({
    summary: 'Open a warehouse or store: its branch and gates in core, or an existing branch',
  })
  .errors(placeErrors)
  .input(OpenInput)
  .output(PlaceWithGates)
  .handler(async ({ input: { gates, ...input }, context: { member, inOrg }, errors }) => {
    await inOrg(async (tx) => {
      const taken = input.branchId
        ? await tx.select({ id: places.id }).from(places).where(eq(places.branchId, input.branchId))
        : [];

      if (taken.length > 0) throw errors.PLACE_TAKEN();

      if (input.sourceBranchId) await placeOf(tx, input.sourceBranchId);
    });

    const branchId = input.branchId
      ? (
          await core
            .forOrg(member.orgId)
            .units.get({ id: input.branchId })
            .catch(passCoreError('branches'))
        ).id
      : (await newBranch(member.orgId, { name: input.name ?? '', code: input.code })).id;

    const made = await Promise.all(gates.map((gate) => newBranch(member.orgId, gate, branchId)));

    await inOrg(async (tx) => {
      const [row] = await tx
        .insert(places)
        .values({
          orgId: member.orgId,
          branchId,
          kind: input.kind,
          posEnabled: input.posEnabled,
          portalEnabled: input.portalEnabled,
          sourceBranchId: input.sourceBranchId,
          createdBy: member.userId,
        })
        .onConflictDoNothing()
        .returning({ id: places.id });

      if (!row) throw errors.PLACE_TAKEN();

      if (made.length > 0)
        await tx.insert(places).values(
          made.map((unit, position) => ({
            orgId: member.orgId,
            branchId: unit.id,
            kind: 'gate' as const,
            parentBranchId: branchId,
            keeperId: gates[position]?.keeperId ?? null,
            position,
            createdBy: member.userId,
          })),
        );
    });

    return placeWithGates(member.orgId, branchId);
  });

const addGate = callsCore(PERMISSIONS.placeManage)
  .route({ summary: 'Add a gate to a warehouse: a branch under it in core' })
  .input(GateInput.extend({ warehouseBranchId: Id }))
  .output(Place)
  .handler(async ({ input: { warehouseBranchId, ...gate }, context: { member, inOrg } }) => {
    await inOrg((tx) => warehouseOf(tx, warehouseBranchId));

    const unit = await newBranch(member.orgId, gate, warehouseBranchId);

    const row = await inOrg(async (tx) => {
      const [gates] = await tx
        .select({ value: count() })
        .from(places)
        .where(eq(places.parentBranchId, warehouseBranchId));

      await tx.insert(places).values({
        orgId: member.orgId,
        branchId: unit.id,
        kind: 'gate',
        parentBranchId: warehouseBranchId,
        keeperId: gate.keeperId ?? null,
        position: gates?.value ?? 0,
        createdBy: member.userId,
      });

      return placeOf(tx, unit.id);
    });

    const [place] = await named(member.orgId, [row]);

    if (!place) throw notFound();

    return place;
  });

const update = callsCore(PERMISSIONS.placeManage)
  .route({
    summary: 'Change a place’s keeper, order, tills, portal or source; what is left out stays',
  })
  .input(
    z.object({
      branchId: Id,
      keeperId: Id.nullable().optional(),
      position: z.number().int().min(0).max(10_000).optional(),
      posEnabled: z.boolean().optional(),
      portalEnabled: z.boolean().optional(),
      sourceBranchId: Id.nullable().optional(),
    }),
  )
  .output(Place)
  .handler(async ({ input: { branchId, ...fields }, context: { member, inOrg } }) => {
    const row = await inOrg(async (tx) => {
      await placeOf(tx, branchId);

      if (fields.sourceBranchId === branchId)
        throw new ORPCError('BAD_REQUEST', { message: 'A place gets its goods from another one' });

      if (fields.sourceBranchId) await placeOf(tx, fields.sourceBranchId);

      await tx.update(places).set(fields).where(eq(places.branchId, branchId));

      return placeOf(tx, branchId);
    });

    const [place] = await named(member.orgId, [row]);

    if (!place) throw notFound();

    return place;
  });

export const placeProcedures = { list, open, addGate, update };
