import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, getTableColumns, ilike, inArray, or, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { b2bStores, companies, CREDIT_DAYS, zones } from '#/db/schema.ts';
import { zoneOf } from '#/modules/b2b/zones.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { reads, writes } from '#/orpc.ts';
import { numberOrNoteMatch } from '#/modules/stock/numbers.ts';

const { orgId: _orgId, ...columns } = getTableColumns(b2bStores);

const withZone = {
  ...columns,
  zoneCode: sql<
    string | null
  >`(select zone.code from ${zones} zone where zone.id = ${b2bStores}.zone_id)`,
};

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: b2bStores.status },
  'subject.zoneId': { type: 'select', expr: b2bStores.zoneId },
  'subject.companyId': { type: 'company', expr: b2bStores.companyId },
  'subject.creditDays': { type: 'select', expr: sql`${b2bStores.creditDays}::text` },
  'subject.creditLimit': { type: 'number', expr: b2bStores.creditLimit },
  'subject.alcoholLicensed': { type: 'boolean', expr: b2bStores.alcoholLicensed },
  'subject.createdAt': { type: 'date', expr: b2bStores.createdAt },
} satisfies FilterFields;

export const B2bStore = createSelectSchema(b2bStores)
  .omit({ orgId: true })
  .extend({ zoneCode: z.string().nullable() });

const Money = z.coerce.number().int().min(0).max(1e15);

export const CreditDays = z.coerce
  .number()
  .int()
  .refine((days) => CREDIT_DAYS.some((allowed) => allowed === days), {
    message: 'Credit is 0, 14, 30 or 45 days',
  });

const StoreFields = z.object({
  registerNumber: z.string().trim().max(20).default(''),
  zoneId: z.string().trim().min(1).max(100).nullable().default(null),
  address: z.string().trim().max(500).default(''),
  requestedCreditLimit: Money.default(0),
  alcoholLicensed: z.boolean().default(false),
  note: z.string().trim().max(2000).default(''),
});

const StoreInput = StoreFields.extend({
  companyId: z.string().trim().min(1).max(100),
  creditDays: CreditDays.default(0),
});

const storeErrors = {
  HAS_ACCOUNT: { status: 409, message: 'This company already has a B2B account' },
  DECIDED: { status: 409, message: 'Only a pending or rejected application is deleted' },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such store' });

export const storeOf = async (tx: Tx, id: string) => {
  const [store] = await tx.select(withZone).from(b2bStores).where(eq(b2bStores.id, id));

  if (!store) throw notFound();

  return store;
};

export const lockedStore = async (tx: Tx, id: string) => {
  const [store] = await tx
    .select({ status: b2bStores.status })
    .from(b2bStores)
    .where(eq(b2bStores.id, id))
    .for('update');

  if (!store) throw notFound();

  return store;
};

const list = reads(PERMISSIONS.b2bView)
  .route({ method: 'GET', summary: 'List B2B stores, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(B2bStore), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;

    const rows = await tx
      .select(withZone)
      .from(b2bStores)
      .where(
        and(
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          input.search
            ? or(
                numberOrNoteMatch(b2bStores.registerNumber, b2bStores.address, input.search),
                inArray(
                  b2bStores.companyId,
                  tx
                    .select({ id: companies.id })
                    .from(companies)
                    .where(ilike(companies.primaryName, `%${escapeLike(input.search)}%`)),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(b2bStores.createdAt), desc(b2bStores.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.b2bView)
  .route({ method: 'GET', summary: 'Get one B2B store' })
  .input(z.object({ id: z.string() }))
  .output(B2bStore)
  .handler(async ({ input, context: { tx } }) => storeOf(tx, input.id));

const create = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Register a store for B2B ordering; it waits for approval' })
  .errors(storeErrors)
  .input(StoreInput)
  .output(B2bStore)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await activeCompanyOf(tx, input.companyId);

    if (input.zoneId) await zoneOf(tx, input.zoneId);

    const [created] = await tx
      .insert(b2bStores)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .onConflictDoNothing({ target: [b2bStores.orgId, b2bStores.companyId] })
      .returning({ id: b2bStores.id });

    if (!created) throw errors.HAS_ACCOUNT();

    return storeOf(tx, created.id);
  });

const update = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Change a B2B store’s details' })
  .input(StoreFields.extend({ id: z.string() }))
  .output(B2bStore)
  .handler(async ({ input: { id, ...fields }, context: { tx } }) => {
    await lockedStore(tx, id);

    if (fields.zoneId) await zoneOf(tx, fields.zoneId);

    await tx.update(b2bStores).set(fields).where(eq(b2bStores.id, id));

    return storeOf(tx, id);
  });

const remove = writes(PERMISSIONS.b2bManage)
  .route({ summary: 'Delete a pending or rejected store application' })
  .errors(storeErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    const { status } = await lockedStore(tx, input.id);

    if (status !== 'pending' && status !== 'rejected') throw errors.DECIDED();

    await tx.delete(b2bStores).where(eq(b2bStores.id, input.id));

    return { id: input.id };
  });

export const storeProcedures = { list, get, create, update, remove };
