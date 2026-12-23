import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import {
  and,
  type Column,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  b2bStores,
  companies,
  CONTACT_STATUSES,
  creditMoves,
  notes,
  orders,
  productTerms,
  stockDocuments,
  storeVisits,
} from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(companies);

const Company = createSelectSchema(companies).omit({ orgId: true });

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: companies.status },
  'subject.createdAt': { type: 'date', expr: companies.createdAt },
  'subject.createdBy': { type: 'member', expr: companies.createdBy },
} satisfies FilterFields;

const Id = z.string().trim().min(1).max(100);

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const CompanyFields = z.object({
  primaryName: z.string().trim().min(1).max(300),
  registerNumber: optional(20),
  primaryPhone: optional(40),
  primaryEmail: z
    .email()
    .max(200)
    .nullish()
    .or(z.literal(''))
    .transform((value) => value || null),
  address: z.string().trim().max(1000).default(''),
  note: z.string().trim().max(5000).default(''),
});

const companyErrors = {
  REGISTER_TAKEN: { status: 409, message: 'Another company has this register number' },
  IN_USE: {
    status: 409,
    message: 'Orders, stock, products or visits name this company: archive it instead',
  },
};

export const companyOf = async (tx: Tx, id: string) => {
  const [company] = await tx.select(columns).from(companies).where(eq(companies.id, id));

  if (!company) throw new ORPCError('NOT_FOUND', { message: 'No such company' });

  return company;
};

export const activeCompanyOf = async (tx: Tx, id: string) => {
  const company = await companyOf(tx, id);

  if (company.status !== 'active')
    throw new ORPCError('BAD_REQUEST', { message: `${company.primaryName} is archived` });

  return company;
};

const registerTaken = async (tx: Tx, registerNumber: string | null, id = '') => {
  if (!registerNumber) return false;

  const [other] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.registerNumber, registerNumber), ne(companies.id, id)));

  return other !== undefined;
};

/** Companies whose name, register, phone or email has `search` in it. */
export const companiesMatching = (search: string | undefined) => {
  if (!search) return undefined;

  const like = `%${escapeLike(search)}%`;

  return or(
    ilike(companies.primaryName, like),
    ilike(companies.registerNumber, like),
    ilike(companies.primaryPhone, like),
    ilike(companies.primaryEmail, like),
  );
};

export const companyMatches = (companyId: Column, search: string | undefined) =>
  search
    ? sql`${companyId} in (select ${companies.id} from ${companies} where ${companiesMatching(search)})`
    : undefined;

const list = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'List companies, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      status: z.enum(CONTACT_STATUSES).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Company))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
      companiesMatching(input.search),
      input.status ? eq(companies.status, input.status) : undefined,
    );

    const rows = await tx
      .select(columns)
      .from(companies)
      .where(where)
      .orderBy(desc(companies.createdAt), desc(companies.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(companies).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const byIds = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'Get companies by id, archived ones too' })
  .input(z.object({ ids: z.array(Id).max(500) }))
  .output(z.object({ data: z.array(Company) }))
  .handler(async ({ input, context: { tx } }) => ({
    data:
      input.ids.length === 0
        ? []
        : await tx.select(columns).from(companies).where(inArray(companies.id, input.ids)),
  }));

const get = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'Get one company' })
  .input(z.object({ id: z.string() }))
  .output(Company)
  .handler(async ({ input, context: { tx } }) => companyOf(tx, input.id));

const create = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Add a company' })
  .errors(companyErrors)
  .input(CompanyFields)
  .output(Company)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (await registerTaken(tx, input.registerNumber)) throw errors.REGISTER_TAKEN();

    const [created] = await tx
      .insert(companies)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const update = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Change a company' })
  .errors(companyErrors)
  .input(CompanyFields.extend({ id: z.string() }))
  .output(Company)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    await companyOf(tx, id);

    if (await registerTaken(tx, fields.registerNumber, id)) throw errors.REGISTER_TAKEN();

    await tx.update(companies).set(fields).where(eq(companies.id, id));

    return companyOf(tx, id);
  });

const setStatus = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Archive a company, or bring it back' })
  .input(z.object({ id: z.string(), status: z.enum(CONTACT_STATUSES) }))
  .output(Company)
  .handler(async ({ input, context: { tx } }) => {
    await companyOf(tx, input.id);

    await tx.update(companies).set({ status: input.status }).where(eq(companies.id, input.id));

    return companyOf(tx, input.id);
  });

const usedBy = (tx: Tx, id: string) =>
  tx
    .select({
      brands: exists(tx.select().from(productTerms).where(eq(productTerms.supplierId, id))),
      visited: exists(tx.select().from(storeVisits).where(eq(storeVisits.storeId, id))),
      store: exists(tx.select().from(b2bStores).where(eq(b2bStores.companyId, id))),
      buys: exists(tx.select().from(orders).where(eq(orders.companyId, id))),
      owes: exists(tx.select().from(creditMoves).where(eq(creditMoves.companyId, id))),
      supplied: exists(tx.select().from(stockDocuments).where(eq(stockDocuments.supplierId, id))),
      complained: exists(tx.select().from(notes).where(eq(notes.companyId, id))),
    })
    .from(companies)
    .where(eq(companies.id, id));

const remove = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Delete a company nothing names yet' })
  .errors(companyErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    const [company] = await usedBy(tx, input.id);

    if (!company) throw new ORPCError('NOT_FOUND', { message: 'No such company' });

    if (Object.values(company).some(Boolean)) throw errors.IN_USE();

    await tx.delete(companies).where(eq(companies.id, input.id));

    return { id: input.id };
  });

export const companyProcedures = { list, byIds, get, create, update, setStatus, remove };
