import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, gt, ilike, isNotNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  b2bStores,
  companies,
  creditMoves,
  orderPayments,
  orders,
  STORE_STATUSES,
} from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { isWaiting, standingExprs } from './ledger.ts';

const Account = z.object({
  companyId: z.string(),
  primaryName: z.string(),
  registerNumber: z.string().nullable(),
  storeId: z.string().nullable(),
  storeStatus: z.enum(STORE_STATUSES).nullable(),
  creditLimit: z.number(),
  creditDays: z.number(),
  balance: z.number(),
  overdue: z.number(),
  available: z.number(),
  /** Transfers its drivers wrote down that wait to be matched to the account. */
  waiting: z.number(),
  lastMovedAt: z.date().nullable(),
});

const accountsOf = (tx: Tx, at: Date) => {
  const standing = tx.$with('retail_credit_standing').as(
    tx
      .select({
        companyId: creditMoves.companyId,
        balance: standingExprs(at).balance.as('balance'),
        overdue: standingExprs(at).overdue.as('overdue'),
        lastMovedAt: sql<Date>`max(${creditMoves.occurredAt})`.as('last_moved_at'),
      })
      .from(creditMoves)
      .groupBy(creditMoves.companyId),
  );

  const waiting = tx.$with('retail_transfers_waiting').as(
    tx
      .select({
        companyId: orders.companyId,
        amount: sql<number>`sum(${orderPayments.amount})`.as('waiting'),
      })
      .from(orderPayments)
      .innerJoin(orders, eq(orders.id, orderPayments.orderId))
      .where(isWaiting)
      .groupBy(orders.companyId),
  );

  const balance = sql<number>`coalesce(${standing.balance}, 0)`;
  const overdue = sql<number>`coalesce(${standing.overdue}, 0)`;
  const limit = sql<number>`coalesce(${b2bStores.creditLimit}, 0)`;

  const columns = {
    companyId: companies.id,
    primaryName: companies.primaryName,
    registerNumber: companies.registerNumber,
    storeId: b2bStores.id,
    storeStatus: b2bStores.status,
    creditLimit: limit.mapWith(Number),
    creditDays: sql<number>`coalesce(${b2bStores.creditDays}, 0)`.mapWith(Number),
    balance: balance.mapWith(Number),
    overdue: overdue.mapWith(Number),
    available: sql<number>`${limit} - ${balance}`.mapWith(Number),
    waiting: sql<number>`coalesce(${waiting.amount}, 0)`.mapWith(Number),
    lastMovedAt: sql<Date | null>`${standing.lastMovedAt}`.mapWith(creditMoves.occurredAt),
  };

  const fields = {
    'subject.balance': { type: 'number', expr: balance },
    'subject.overdue': { type: 'number', expr: overdue },
    'subject.creditLimit': { type: 'number', expr: limit },
    'subject.creditDays': { type: 'select', expr: sql`${b2bStores.creditDays}::text` },
    'subject.storeStatus': { type: 'select', expr: b2bStores.status },
  } satisfies FilterFields;

  const query = () =>
    tx
      .with(standing, waiting)
      .select(columns)
      .from(companies)
      .leftJoin(standing, eq(standing.companyId, companies.id))
      .leftJoin(waiting, eq(waiting.companyId, companies.id))
      .leftJoin(b2bStores, eq(b2bStores.companyId, companies.id));

  return {
    query,
    fields,
    overdue,
    balance,
    onCredit: or(gt(b2bStores.creditLimit, 0), isNotNull(standing.companyId)),
    count: () =>
      tx
        .with(standing)
        .select({ value: count() })
        .from(companies)
        .leftJoin(standing, eq(standing.companyId, companies.id))
        .leftJoin(b2bStores, eq(b2bStores.companyId, companies.id)),
  };
};

const list = reads(PERMISSIONS.creditView)
  .route({ method: 'GET', summary: 'List companies on credit, the most overdue first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Account))
  .handler(async ({ input, context: { tx } }) => {
    const accounts = accountsOf(tx, new Date());
    const like = input.search ? `%${escapeLike(input.search)}%` : undefined;

    const where = and(
      accounts.onCredit,
      compileFilter(accounts.fields, input.filter),
      like
        ? or(ilike(companies.primaryName, like), ilike(companies.registerNumber, like))
        : undefined,
    );

    const rows = await accounts
      .query()
      .where(where)
      .orderBy(desc(accounts.overdue), desc(accounts.balance), desc(companies.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await accounts.count().where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const accountOf = async (tx: Tx, companyId: string) => {
  const [account] = await accountsOf(tx, new Date()).query().where(eq(companies.id, companyId));

  if (!account) throw new ORPCError('NOT_FOUND', { message: 'No such company' });

  return account;
};

const get = reads(PERMISSIONS.creditView)
  .route({ method: 'GET', summary: 'Get a company’s credit terms and what it owes' })
  .input(z.object({ companyId: z.string() }))
  .output(Account)
  .handler(async ({ input, context: { tx } }) => accountOf(tx, input.companyId));

export const creditTotals = async (tx: Tx, at = new Date()) => {
  const perCompany = tx
    .select({
      balance: standingExprs(at).balance.as('balance'),
      overdue: standingExprs(at).overdue.as('overdue'),
    })
    .from(creditMoves)
    .groupBy(creditMoves.companyId)
    .as('per_company');

  const [row] = await tx
    .select({
      owed: sql<number>`coalesce(sum(${perCompany.balance}), 0)`.mapWith(Number),
      overdue: sql<number>`coalesce(sum(${perCompany.overdue}), 0)`.mapWith(Number),
      overdueCompanies: count(sql`nullif(${perCompany.overdue} > 0, false)`),
    })
    .from(perCompany);

  return row ?? { owed: 0, overdue: 0, overdueCompanies: 0 };
};

const summary = reads(PERMISSIONS.creditView)
  .route({ method: 'GET', summary: 'What companies owe in all, and how much of it is overdue' })
  .input(z.object({}).optional())
  .output(z.object({ owed: z.number(), overdue: z.number(), overdueCompanies: z.number() }))
  .handler(async ({ context: { tx } }) => creditTotals(tx));

export const accountProcedures = { list, get, summary };
