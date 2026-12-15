import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, exists, getTableColumns, ilike, inArray, ne, or } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { CONTACT_STATUSES, customers, orders, pointMoves, vouchers } from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(customers);

const Customer = createSelectSchema(customers).omit({ orgId: true });

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: customers.status },
  'subject.companyId': { type: 'company', expr: customers.companyId },
  'subject.createdAt': { type: 'date', expr: customers.createdAt },
  'subject.createdBy': { type: 'member', expr: customers.createdBy },
} satisfies FilterFields;

const Id = z.string().trim().min(1).max(100);

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const CustomerFields = z.object({
  firstName: z.string().trim().min(1).max(200),
  middleName: optional(200),
  lastName: optional(200),
  primaryPhone: optional(40),
  primaryEmail: z
    .email()
    .max(200)
    .nullish()
    .or(z.literal(''))
    .transform((value) => value || null),
  companyId: Id.nullish().transform((id) => id ?? null),
  note: z.string().trim().max(5000).default(''),
});

const customerErrors = {
  PHONE_TAKEN: { status: 409, message: 'Another customer has this phone' },
  IN_USE: {
    status: 409,
    message: 'Orders, points or vouchers name this customer: archive them instead',
  },
};

export const customerOf = async (tx: Tx, id: string) => {
  const [customer] = await tx.select(columns).from(customers).where(eq(customers.id, id));

  if (!customer) throw new ORPCError('NOT_FOUND', { message: 'No such customer' });

  return customer;
};

export const activeCustomerOf = async (tx: Tx, id: string) => {
  const customer = await customerOf(tx, id);

  if (customer.status !== 'active')
    throw new ORPCError('BAD_REQUEST', { message: 'This customer is archived' });

  return customer;
};

const phoneTaken = async (tx: Tx, phone: string | null, id = '') => {
  if (!phone) return false;

  const [other] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.primaryPhone, phone), ne(customers.id, id)));

  return other !== undefined;
};

/** Customers whose name, phone or email has `search` in it. */
export const customersMatching = (search: string | undefined) => {
  if (!search) return undefined;

  const like = `%${escapeLike(search)}%`;

  return or(
    ilike(customers.firstName, like),
    ilike(customers.lastName, like),
    ilike(customers.primaryPhone, like),
    ilike(customers.primaryEmail, like),
  );
};

const list = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'List customers, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      status: z.enum(CONTACT_STATUSES).optional(),
      companyId: Id.optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Customer))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
      customersMatching(input.search),
      input.status ? eq(customers.status, input.status) : undefined,
      input.companyId ? eq(customers.companyId, input.companyId) : undefined,
    );

    const rows = await tx
      .select(columns)
      .from(customers)
      .where(where)
      .orderBy(desc(customers.createdAt), desc(customers.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(customers).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const byIds = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'Get customers by id, archived ones too' })
  .input(z.object({ ids: z.array(Id).max(500) }))
  .output(z.object({ data: z.array(Customer) }))
  .handler(async ({ input, context: { tx } }) => ({
    data:
      input.ids.length === 0
        ? []
        : await tx.select(columns).from(customers).where(inArray(customers.id, input.ids)),
  }));

const get = reads(PERMISSIONS.contactView)
  .route({ method: 'GET', summary: 'Get one customer' })
  .input(z.object({ id: z.string() }))
  .output(Customer)
  .handler(async ({ input, context: { tx } }) => customerOf(tx, input.id));

const create = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Add a customer' })
  .errors(customerErrors)
  .input(CustomerFields)
  .output(Customer)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (await phoneTaken(tx, input.primaryPhone)) throw errors.PHONE_TAKEN();

    if (input.companyId) await activeCompanyOf(tx, input.companyId);

    const [created] = await tx
      .insert(customers)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const update = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Change a customer' })
  .errors(customerErrors)
  .input(CustomerFields.extend({ id: z.string() }))
  .output(Customer)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    const current = await customerOf(tx, id);

    if (await phoneTaken(tx, fields.primaryPhone, id)) throw errors.PHONE_TAKEN();

    if (fields.companyId && fields.companyId !== current.companyId)
      await activeCompanyOf(tx, fields.companyId);

    await tx.update(customers).set(fields).where(eq(customers.id, id));

    return customerOf(tx, id);
  });

const setStatus = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Archive a customer, or bring them back' })
  .input(z.object({ id: z.string(), status: z.enum(CONTACT_STATUSES) }))
  .output(Customer)
  .handler(async ({ input, context: { tx } }) => {
    await customerOf(tx, input.id);

    await tx.update(customers).set({ status: input.status }).where(eq(customers.id, input.id));

    return customerOf(tx, input.id);
  });

const usedBy = (tx: Tx, id: string) =>
  tx
    .select({
      buys: exists(tx.select().from(orders).where(eq(orders.customerId, id))),
      points: exists(tx.select().from(pointMoves).where(eq(pointMoves.customerId, id))),
      vouchers: exists(tx.select().from(vouchers).where(eq(vouchers.customerId, id))),
    })
    .from(customers)
    .where(eq(customers.id, id));

const remove = writes(PERMISSIONS.contactManage)
  .route({ summary: 'Delete a customer nothing names yet' })
  .errors(customerErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    const [customer] = await usedBy(tx, input.id);

    if (!customer) throw new ORPCError('NOT_FOUND', { message: 'No such customer' });

    if (Object.values(customer).some(Boolean)) throw errors.IN_USE();

    await tx.delete(customers).where(eq(customers.id, input.id));

    return { id: input.id };
  });

export const customerProcedures = { list, byIds, get, create, update, setStatus, remove };
