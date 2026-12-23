import type { Unit } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import {
  AIMAGS,
  DeliveryPaymentType,
  gates,
  orders,
  places,
  pos,
  stockDocuments,
} from '#/db/schema.ts';
import { callsCore } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkReach } from './access.ts';
import {
  Id,
  named,
  Place,
  PlaceWithGates,
  placeOf,
  placeWithGates,
  warehouseOf,
} from './places.ts';

/** A transaction in the member's organisation, as `callsCore` hands it. */
type InOrg = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;

const Name = z.string().trim().min(1).max(200);

const Code = z.string().trim().min(1).max(50).optional();

export const GateInput = z.object({ name: Name, code: Code, keeperId: Id.optional() });

/** Where in the aimag it stands: the soum, street or landmark; empty is none. */
const Address = z
  .string()
  .trim()
  .max(500)
  .transform((address) => address || null);

const placeErrors = {
  PLACE_TAKEN: { status: 409, message: 'The branch is a warehouse or store already' },
  NAME_TAKEN: { status: 409, message: 'A warehouse or store has this name already' },
  PLACE_IN_USE: {
    status: 409,
    message: 'The place holds stock or open work: its department changes once it is empty',
  },
};

const OpenInput = z
  .object({
    kind: z.enum(['warehouse', 'store']),
    /** A branch core has already: no branch is added. */
    branchId: Id.optional(),
    /** A new branch's name and code, when no branch is picked. */
    name: Name.optional(),
    code: Code,
    /** The department whose stock the place keeps: one core has, or a new one by name. */
    departmentId: Id.optional(),
    departmentName: Name.optional(),
    aimag: z.enum(AIMAGS),
    address: Address.optional(),
    gates: z
      .array(GateInput)
      .max(50)
      .default([])
      .refine((rows) => new Set(rows.map((gate) => gate.name)).size === rows.length, {
        message: 'Each gate has its own name',
      }),
    /** Who picks the general list: the goods at no gate. */
    keeperId: Id.optional(),
    /** Opened with tills: its POS is made with it, named after it. */
    withPos: z.boolean().default(false),
    portalEnabled: z.boolean().default(false),
    sourceBranchId: Id.nullish().transform((id) => id ?? null),
  })
  .refine((place) => (place.branchId === undefined) !== (place.name === undefined), {
    message: 'Pick a branch, or name a new one',
    path: ['branchId'],
  })
  .refine((place) => (place.departmentId === undefined) !== (place.departmentName === undefined), {
    message: 'Pick a department, or name a new one',
    path: ['departmentId'],
  })
  .refine((place) => place.kind === 'warehouse' || place.gates.length === 0, {
    message: 'Only a warehouse has gates',
    path: ['gates'],
  });

const sameName = (one: string, other: string) =>
  one.trim().toLocaleLowerCase('mn') === other.trim().toLocaleLowerCase('mn');

const unitsOfKind = async (orgId: string, kind: Unit['kind']) =>
  (await core.forOrg(orgId).units.list({ kind }).catch(passCoreError('branches'))).data;

const unitOf = async (orgId: string, id: string, kind: Unit['kind']) => {
  const unit = await core
    .forOrg(orgId)
    .units.get({ id })
    .catch(passCoreError(kind === 'branch' ? 'branches' : 'departments'));

  if (unit.kind !== kind)
    throw new ORPCError('BAD_REQUEST', {
      message: kind === 'branch' ? 'Pick a branch' : 'Pick a department',
    });

  return unit;
};

/**
 * The branch a new place opens at: the one picked, or one named. A branch of that name that is no
 * place yet is taken as it is (an open that stopped halfway, sent again); a new name makes one.
 */
const branchFor = async (
  orgId: string,
  input: Pick<z.infer<typeof OpenInput>, 'branchId' | 'name' | 'code'>,
  isPlace: (branchIds: string[]) => Promise<string | undefined>,
) => {
  if (input.branchId) {
    const unit = await unitOf(orgId, input.branchId, 'branch');

    if (await isPlace([unit.id])) throw new ORPCError('PLACE_TAKEN', placeErrors.PLACE_TAKEN);

    return { id: unit.id, name: unit.name };
  }

  const name = input.name ?? '';
  const same = (await unitsOfKind(orgId, 'branch')).filter((unit) => sameName(unit.name, name));

  if (await isPlace(same.map((unit) => unit.id)))
    throw new ORPCError('NAME_TAKEN', placeErrors.NAME_TAKEN);

  const [found] = same;

  if (found) return { id: found.id, name: found.name };

  const made = await core
    .forOrg(orgId)
    .units.create({ kind: 'branch', name, code: input.code })
    .catch(passCoreError('branches'));

  return { id: made.id, name: made.name };
};

/** The department a place keeps its stock in: the one picked, one of that name, or a new one. */
const departmentFor = async (
  orgId: string,
  input: Pick<z.infer<typeof OpenInput>, 'departmentId' | 'departmentName'>,
) => {
  if (input.departmentId) return (await unitOf(orgId, input.departmentId, 'department')).id;

  const name = input.departmentName ?? '';
  const found = (await unitsOfKind(orgId, 'department')).find((unit) => sameName(unit.name, name));

  if (found) return found.id;

  return (
    await core
      .forOrg(orgId)
      .units.create({ kind: 'department', name })
      .catch(passCoreError('departments'))
  ).id;
};

const open = callsCore(PERMISSIONS.placeManage)
  .route({
    summary:
      'Open a warehouse or store at a branch and department, picked or made in core: its gates, and its POS with it. Sent again, it finishes what stopped halfway',
  })
  .errors(placeErrors)
  .input(OpenInput)
  .output(PlaceWithGates)
  .handler(async ({ input, context: { member, inOrg } }) => {
    const { gates: gateRows, withPos, ...fields } = input;

    if (fields.sourceBranchId) {
      const source = fields.sourceBranchId;

      await inOrg((tx) => warehouseOf(tx, source));
    }

    const isPlace = (branchIds: string[]) =>
      inOrg(async (tx) => {
        const [taken] = branchIds.length
          ? await tx
              .select({ branchId: places.branchId })
              .from(places)
              .where(inArray(places.branchId, branchIds))
          : [];

        return taken?.branchId;
      });

    const branch = await branchFor(member.orgId, fields, isPlace);
    const departmentId = await departmentFor(member.orgId, fields);

    await inOrg(async (tx) => {
      const [made] = await tx
        .insert(places)
        .values({
          orgId: member.orgId,
          branchId: branch.id,
          kind: fields.kind,
          departmentId,
          keeperId: fields.keeperId ?? null,
          aimag: fields.aimag,
          address: fields.address ?? null,
          portalEnabled: fields.portalEnabled,
          sourceBranchId: fields.sourceBranchId,
          createdBy: member.userId,
        })
        .onConflictDoNothing({ target: [places.orgId, places.branchId] })
        .returning({ id: places.id });

      // Sent again after it was saved: it stands as it was.
      if (!made) return;

      if (gateRows.length > 0)
        await tx.insert(gates).values(
          gateRows.map((gate, position) => ({
            orgId: member.orgId,
            warehouseBranchId: branch.id,
            name: gate.name,
            code: gate.code ?? null,
            keeperId: gate.keeperId ?? null,
            position,
            createdBy: member.userId,
          })),
        );

      if (withPos)
        await tx
          .insert(pos)
          .values({
            orgId: member.orgId,
            name: branch.name,
            branchId: branch.id,
            createdBy: member.userId,
          })
          .onConflictDoNothing();
    });

    return placeWithGates(member.orgId, branch.id);
  });

/** Whether a place holds goods or open work in its department: then the department stays. */
const inUse = async (
  orgId: string,
  place: { branchId: string; departmentId: string | null },
  inOrg: InOrg,
) => {
  const busy = await inOrg(async (tx) => {
    const [order] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          inArray(orders.status, ['draft', 'accepted', 'shipped']),
          or(eq(orders.branchId, place.branchId), eq(orders.toBranchId, place.branchId)),
        ),
      )
      .limit(1);

    const [draft] = await tx
      .select({ id: stockDocuments.id })
      .from(stockDocuments)
      .where(
        and(
          eq(stockDocuments.status, 'draft'),
          or(
            eq(stockDocuments.branchId, place.branchId),
            eq(stockDocuments.toBranchId, place.branchId),
          ),
        ),
      )
      .limit(1);

    return order !== undefined || draft !== undefined;
  });

  if (busy) return true;

  const { data } = await core
    .forOrg(orgId)
    .stockMoves.balances({ branchId: place.branchId, departmentId: place.departmentId ?? '_' })
    .catch(passCoreError('stock'));

  return data.some((lot) => lot.count !== 0);
};

const update = callsCore(PERMISSIONS.placeManage)
  .route({
    summary:
      'Change a place’s department, keeper, order, location, portal, delivery payment types or the warehouse it asks first; what is left out stays',
  })
  .errors(placeErrors)
  .input(
    z.object({
      branchId: Id,
      departmentId: Id.optional(),
      keeperId: Id.nullable().optional(),
      position: z.number().int().min(0).max(10_000).optional(),
      portalEnabled: z.boolean().optional(),
      sourceBranchId: Id.nullable().optional(),
      aimag: z.enum(AIMAGS).optional(),
      address: Address.nullable().optional(),
      paymentTypes: z
        .array(DeliveryPaymentType)
        .max(20)
        .refine((types) => new Set(types.map((one) => one.type)).size === types.length, {
          message: 'Each payment type has its own code',
        })
        .optional(),
    }),
  )
  .output(Place)
  .handler(async ({ input: { branchId, ...fields }, context: { member, inOrg } }) => {
    await checkReach(member, branchId);

    const place = await inOrg((tx) => placeOf(tx, branchId));

    if (fields.sourceBranchId === branchId)
      throw new ORPCError('BAD_REQUEST', { message: 'A place gets its goods from another one' });

    if (fields.sourceBranchId) {
      const source = fields.sourceBranchId;

      await inOrg((tx) => warehouseOf(tx, source));
    }

    if (fields.departmentId !== undefined && fields.departmentId !== place.departmentId) {
      await unitOf(member.orgId, fields.departmentId, 'department');

      if (await inUse(member.orgId, place, inOrg))
        throw new ORPCError('PLACE_IN_USE', placeErrors.PLACE_IN_USE);
    }

    const row = await inOrg(async (tx) => {
      await tx.update(places).set(fields).where(eq(places.branchId, branchId));

      return placeOf(tx, branchId);
    });

    const [shown] = await named(member.orgId, [row]);

    if (!shown) throw new ORPCError('NOT_FOUND', { message: 'No such place' });

    return shown;
  });

export const placeWrites = { open, update };
