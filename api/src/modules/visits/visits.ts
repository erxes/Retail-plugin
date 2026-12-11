import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { storeVisits, visitChecks } from '#/db/schema.ts';
import { activeCompanyOf, companyMatches } from '#/modules/contacts/companies.ts';
import { reads, writes } from '#/orpc.ts';

const { orgId: _visitOrg, ...columns } = getTableColumns(storeVisits);

const { orgId: _checkOrg, ...checkColumns } = getTableColumns(visitChecks);

const checksCount = (where: string) =>
  sql`(select count(*) from ${visitChecks} item where item.visit_id = ${storeVisits}.id and ${sql.raw(where)})`.mapWith(
    Number,
  );

const withProgress = {
  ...columns,
  checksDone: checksCount('item.done'),
  checksTotal: checksCount('true'),
};

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: storeVisits.status },
  'subject.assignedTo': { type: 'member', expr: storeVisits.assignedTo },
  'subject.storeId': { type: 'company', expr: storeVisits.storeId },
  'subject.plannedAt': { type: 'date', expr: storeVisits.plannedAt },
} satisfies FilterFields;

const StoreVisit = createSelectSchema(storeVisits)
  .omit({ orgId: true })
  .extend({ checksDone: z.number(), checksTotal: z.number() });

const VisitCheck = createSelectSchema(visitChecks).omit({ orgId: true });

export const StoreVisitWithChecks = StoreVisit.extend({ checks: z.array(VisitCheck) });

const Id = z.string().trim().min(1).max(100);

const VisitFields = z.object({
  storeId: Id,
  assignedTo: Id,
  plannedAt: z.coerce.date(),
  note: z.string().trim().max(2000).default(''),
});

const VisitInput = VisitFields.extend({
  checks: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
});

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such store visit' });

export const visitWithChecks = async (tx: Tx, id: string) => {
  const [visit] = await tx.select(withProgress).from(storeVisits).where(eq(storeVisits.id, id));

  if (!visit) throw notFound();

  const checks = await tx
    .select(checkColumns)
    .from(visitChecks)
    .where(eq(visitChecks.visitId, id))
    .orderBy(asc(visitChecks.position));

  return { ...visit, checks };
};

export const lockedVisit = async (tx: Tx, id: string) => {
  const [visit] = await tx
    .select({ status: storeVisits.status, assignedTo: storeVisits.assignedTo })
    .from(storeVisits)
    .where(eq(storeVisits.id, id))
    .for('update');

  if (!visit) throw notFound();

  return visit;
};

const visitErrors = {
  NOT_PLANNED: { status: 409, message: 'Only a planned visit changes; this one has started' },
};

const list = reads(PERMISSIONS.visitView)
  .route({ method: 'GET', summary: 'List store visits, the latest planned first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(StoreVisit), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;

    const rows = await tx
      .select(withProgress)
      .from(storeVisits)
      .where(
        and(
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          companyMatches(storeVisits.storeId, input.search),
        ),
      )
      .orderBy(desc(storeVisits.plannedAt), desc(storeVisits.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.visitView)
  .route({ method: 'GET', summary: 'Get one store visit with its checklist' })
  .input(z.object({ id: z.string() }))
  .output(StoreVisitWithChecks)
  .handler(async ({ input, context: { tx } }) => visitWithChecks(tx, input.id));

const create = writes(PERMISSIONS.visitManage)
  .route({ summary: 'Plan a store visit with its checklist' })
  .input(VisitInput)
  .output(StoreVisitWithChecks)
  .handler(async ({ input: { checks, ...fields }, context: { tx, member } }) => {
    await activeCompanyOf(tx, fields.storeId);

    const [created] = await tx
      .insert(storeVisits)
      .values({ ...fields, orgId: member.orgId, createdBy: member.userId })
      .returning({ id: storeVisits.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    if (checks.length > 0)
      await tx.insert(visitChecks).values(
        checks.map((label, position) => ({
          label,
          position,
          orgId: member.orgId,
          visitId: created.id,
        })),
      );

    return visitWithChecks(tx, created.id);
  });

const update = writes(PERMISSIONS.visitManage)
  .route({ summary: 'Change a planned store visit' })
  .errors(visitErrors)
  .input(VisitFields.extend({ id: z.string() }))
  .output(StoreVisitWithChecks)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    if ((await lockedVisit(tx, id)).status !== 'planned') throw errors.NOT_PLANNED();

    await activeCompanyOf(tx, fields.storeId);
    await tx.update(storeVisits).set(fields).where(eq(storeVisits.id, id));

    return visitWithChecks(tx, id);
  });

const remove = writes(PERMISSIONS.visitManage)
  .route({ summary: 'Delete a planned store visit' })
  .errors(visitErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await lockedVisit(tx, input.id)).status !== 'planned') throw errors.NOT_PLANNED();

    await tx.delete(storeVisits).where(eq(storeVisits.id, input.id));

    return { id: input.id };
  });

export const visitProcedures = { list, get, create, update, remove };
