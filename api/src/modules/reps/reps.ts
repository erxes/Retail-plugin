import { ORPCError } from '@orpc/server';
import { asc, eq, getTableColumns, inArray } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { companies, reps, zones } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(reps);

export const Rep = createSelectSchema(reps).omit({ orgId: true });

const Id = z.string().trim().min(1).max(100);

/** A member's rep row: none for a member who is no rep. */
export const repOf = async (tx: Tx, userId: string) => {
  const [rep] = await tx.select(columns).from(reps).where(eq(reps.userId, userId));

  return rep ?? null;
};

const allFound = async (
  tx: Tx,
  ids: string[],
  table: typeof zones | typeof companies,
  what: string,
) => {
  if (ids.length === 0) return;

  const found = await tx.select({ id: table.id }).from(table).where(inArray(table.id, ids));

  if (found.length !== new Set(ids).size)
    throw new ORPCError('NOT_FOUND', { message: `No such ${what}` });
};

const list = reads(PERMISSIONS.b2bView, PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'List sales reps: their warehouse, zones, brands and target' })
  .input(z.object({}).optional())
  .output(z.object({ items: z.array(Rep) }))
  .handler(async ({ context: { tx } }) => ({
    items: await tx.select(columns).from(reps).orderBy(asc(reps.createdAt), asc(reps.id)),
  }));

const save = writes(PERMISSIONS.b2bManage)
  .route({
    summary:
      'Make a member a sales rep, or change one: the place their orders leave from, their zones, and for a brand rep the suppliers whose goods they sell',
  })
  .input(
    z.object({
      userId: Id,
      branchId: Id,
      zoneIds: z.array(Id).max(100).default([]),
      supplierIds: z.array(Id).max(100).default([]),
      monthlyTarget: z.number().int().min(0).default(0),
    }),
  )
  .output(Rep)
  .handler(async ({ input, context: { tx, member } }) => {
    // A rep sells from a warehouse or a store the manager works at.
    await sellingPlaceOf(tx, input.branchId);
    await checkReach(member, input.branchId);

    await allFound(tx, input.zoneIds, zones, 'zone');
    await allFound(tx, input.supplierIds, companies, 'supplier');

    const fields = {
      ...input,
      zoneIds: [...new Set(input.zoneIds)],
      supplierIds: [...new Set(input.supplierIds)],
      updatedBy: member.userId,
    };

    await tx
      .insert(reps)
      .values({ ...fields, orgId: member.orgId })
      .onConflictDoUpdate({ target: [reps.orgId, reps.userId], set: fields });

    const rep = await repOf(tx, input.userId);

    if (!rep) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return rep;
  });

const remove = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Stop a member being a sales rep; their orders and visits stay' })
  .input(z.object({ userId: Id }))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    const [gone] = await tx
      .delete(reps)
      .where(eq(reps.userId, input.userId))
      .returning({ userId: reps.userId });

    if (!gone) throw new ORPCError('NOT_FOUND', { message: 'No such rep' });

    return gone;
  });

export const repProcedures = { list, save, remove };
