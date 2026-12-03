import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import type { PluginMember } from '@erxes/plugin-sdk';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { storeVisits, visitChecks } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { lockedVisit, StoreVisitWithChecks, visitWithChecks } from './visits.ts';

const workErrors = {
  NOT_YOURS: { status: 403, message: 'Only the member it is assigned to works on this visit' },
  WRONG_STATUS: { status: 409, message: 'The visit is not at that step' },
};

type Errors = { [K in keyof typeof workErrors]: () => Error };

const workable = async (
  tx: Tx,
  member: PluginMember,
  id: string,
  status: 'planned' | 'in_progress',
  errors: Errors,
) => {
  const visit = await lockedVisit(tx, id);

  if (visit.assignedTo !== member.userId && !member.can(PERMISSIONS.visitManage))
    throw errors.NOT_YOURS();

  if (visit.status !== status) throw errors.WRONG_STATUS();

  return visit;
};

const Id = z.object({ id: z.string() });

const checkIn = writes(PERMISSIONS.visitWork)
  .route({ summary: 'Check in at the store of a planned visit' })
  .errors(workErrors)
  .input(Id)
  .output(StoreVisitWithChecks)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await workable(tx, member, input.id, 'planned', errors);
    await tx
      .update(storeVisits)
      .set({ status: 'in_progress', checkedInAt: new Date() })
      .where(eq(storeVisits.id, input.id));

    return visitWithChecks(tx, input.id);
  });

const check = writes(PERMISSIONS.visitWork)
  .route({ summary: 'Tick a checklist item of a visit in progress' })
  .errors(workErrors)
  .input(
    z.object({
      id: z.string(),
      checkId: z.string(),
      done: z.boolean(),
      note: z.string().trim().max(2000).optional(),
    }),
  )
  .output(StoreVisitWithChecks)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await workable(tx, member, input.id, 'in_progress', errors);

    const [changed] = await tx
      .update(visitChecks)
      .set({ done: input.done, ...(input.note === undefined ? {} : { note: input.note }) })
      .where(and(eq(visitChecks.id, input.checkId), eq(visitChecks.visitId, input.id)))
      .returning({ id: visitChecks.id });

    if (!changed) throw new ORPCError('NOT_FOUND', { message: 'No such checklist item' });

    return visitWithChecks(tx, input.id);
  });

const complete = writes(PERMISSIONS.visitWork)
  .route({ summary: 'Complete a visit in progress' })
  .errors(workErrors)
  .input(Id)
  .output(StoreVisitWithChecks)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await workable(tx, member, input.id, 'in_progress', errors);
    await tx
      .update(storeVisits)
      .set({ status: 'done', completedAt: new Date() })
      .where(eq(storeVisits.id, input.id));

    return visitWithChecks(tx, input.id);
  });

const miss = writes(PERMISSIONS.visitManage)
  .route({ summary: 'Mark a planned visit missed' })
  .errors(workErrors)
  .input(Id)
  .output(StoreVisitWithChecks)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await workable(tx, member, input.id, 'planned', errors);
    await tx.update(storeVisits).set({ status: 'missed' }).where(eq(storeVisits.id, input.id));

    return visitWithChecks(tx, input.id);
  });

export const workProcedures = { checkIn, check, complete, miss };
