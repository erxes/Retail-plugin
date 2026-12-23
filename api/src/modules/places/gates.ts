import { ORPCError } from '@orpc/server';
import { and, count, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { gates, pickLists, productPlaces } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkReach } from './access.ts';
import { Gate, gateOf } from './gateRows.ts';
import { GateInput } from './open.ts';
import { Id, warehouseOf } from './places.ts';

const gateErrors = {
  GATE_NAME_TAKEN: { status: 409, message: 'The warehouse has a gate of this name' },
  GATE_IN_USE: {
    status: 409,
    message: 'Goods are placed at the gate or its lists are open: move them first',
  },
  GATE_ARCHIVED: { status: 409, message: 'The gate is archived' },
};

const addGate = writes(PERMISSIONS.placeManage)
  .route({ summary: 'Add a gate to a warehouse: a picking zone and its keeper, in retail' })
  .errors(gateErrors)
  .input(GateInput.extend({ warehouseBranchId: Id }))
  .output(Gate)
  .handler(async ({ input: { warehouseBranchId, ...gate }, context: { tx, member }, errors }) => {
    await checkReach(member, warehouseBranchId);
    await warehouseOf(tx, warehouseBranchId);

    const [before] = await tx
      .select({ value: count() })
      .from(gates)
      .where(eq(gates.warehouseBranchId, warehouseBranchId));

    const [made] = await tx
      .insert(gates)
      .values({
        orgId: member.orgId,
        warehouseBranchId,
        name: gate.name,
        code: gate.code ?? null,
        keeperId: gate.keeperId ?? null,
        position: before?.value ?? 0,
        createdBy: member.userId,
      })
      .onConflictDoNothing({ target: [gates.orgId, gates.warehouseBranchId, gates.name] })
      .returning({ id: gates.id });

    if (!made) throw errors.GATE_NAME_TAKEN();

    return gateOf(tx, made.id);
  });

const updateGate = writes(PERMISSIONS.placeManage)
  .route({
    summary:
      'Rename a gate, give it another keeper or move it in the order; its open lists go to the new keeper',
  })
  .errors(gateErrors)
  .input(
    z.object({
      id: Id,
      name: z.string().trim().min(1).max(200).optional(),
      code: z.string().trim().max(50).nullable().optional(),
      keeperId: Id.nullable().optional(),
      position: z.number().int().min(0).max(10_000).optional(),
    }),
  )
  .output(Gate)
  .handler(async ({ input: { id, ...fields }, context: { tx, member }, errors }) => {
    const gate = await gateOf(tx, id);

    await checkReach(member, gate.warehouseBranchId);

    if (gate.archivedAt) throw errors.GATE_ARCHIVED();

    const [other] = fields.name
      ? await tx
          .select({ id: gates.id })
          .from(gates)
          .where(
            and(
              eq(gates.warehouseBranchId, gate.warehouseBranchId),
              eq(gates.name, fields.name),
              ne(gates.id, id),
            ),
          )
      : [];

    if (other) throw errors.GATE_NAME_TAKEN();

    await tx
      .update(gates)
      .set({
        ...fields,
        ...(fields.code === undefined ? {} : { code: fields.code || null }),
        updatedBy: member.userId,
      })
      .where(eq(gates.id, id));

    return gateOf(tx, id);
  });

const archiveGate = writes(PERMISSIONS.placeManage)
  .route({
    summary:
      'Archive a gate no goods are placed at and no open list waits on: it keeps its history and takes nothing new',
  })
  .errors(gateErrors)
  .input(z.object({ id: Id }))
  .output(Gate)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const gate = await gateOf(tx, input.id);

    await checkReach(member, gate.warehouseBranchId);

    const [placed] = await tx
      .select({ id: productPlaces.id })
      .from(productPlaces)
      .where(eq(productPlaces.gateId, input.id))
      .limit(1);

    const [open] = await tx
      .select({ id: pickLists.id })
      .from(pickLists)
      .where(and(eq(pickLists.gateId, input.id), ne(pickLists.status, 'done')))
      .limit(1);

    if (placed || open) throw errors.GATE_IN_USE();

    await tx
      .update(gates)
      .set({ archivedAt: gate.archivedAt ?? new Date(), updatedBy: member.userId })
      .where(eq(gates.id, input.id));

    return gateOf(tx, input.id);
  });

/** Fails unless the gate is one of the warehouse's, and in use. */
export const liveGateOf = async (
  tx: Parameters<typeof gateOf>[0],
  warehouseBranchId: string,
  id: string,
) => {
  const gate = await gateOf(tx, id);

  if (gate.warehouseBranchId !== warehouseBranchId)
    throw new ORPCError('BAD_REQUEST', { message: 'The gate is not one of this warehouse’s' });

  if (gate.archivedAt)
    throw new ORPCError('GATE_ARCHIVED', { status: 409, message: 'The gate is archived' });

  return gate;
};

export const gateProcedures = { addGate, updateGate, archiveGate };
