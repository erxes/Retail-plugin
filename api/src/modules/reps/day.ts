import { escapeLike } from '@erxes/plugin-sdk/filter';
import { and, asc, eq, gte, inArray, lt, ne, notInArray, or, sql, ilike } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { addDays, dayIn, LOCAL_ZONE, startOfDay } from '#/days.ts';
import {
  b2bStores,
  companies,
  creditMoves,
  orders,
  STORE_STATUSES,
  storeVisits,
  VISIT_STATUSES,
} from '#/db/schema.ts';
import { standingExprs } from '#/modules/credit/ledger.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { repOf } from './reps.ts';

const Stop = z.object({
  visitId: z.string(),
  companyId: z.string(),
  name: z.string(),
  address: z.string(),
  plannedAt: z.date(),
  status: z.enum(VISIT_STATUSES),
  checkedInAt: z.date().nullable(),
  orderId: z.string().nullable(),
  orderNumber: z.string().nullable(),
  orderTotal: z.number().nullable(),
  overdue: z.number(),
});

const Today = z.object({
  date: z.string(),
  ordersCount: z.number(),
  ordersTotal: z.number(),
  visitsDone: z.number(),
  visitsTotal: z.number(),
  monthlyTarget: z.number(),
  monthSales: z.number(),
  stops: z.array(Stop),
});

const nextMonth = (day: string) => {
  const [year = 1970, month = 1] = day.split('-').map(Number);

  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
};

const overdueOf = async (tx: Tx, companyIds: string[]) => {
  if (companyIds.length === 0) return new Map<string, number>();

  const rows = await tx
    .select({ companyId: creditMoves.companyId, overdue: standingExprs(new Date()).overdue })
    .from(creditMoves)
    .where(inArray(creditMoves.companyId, companyIds))
    .groupBy(creditMoves.companyId);

  return new Map(rows.map((row) => [row.companyId, row.overdue]));
};

const sold = (userId: string, from: string, to: string) =>
  and(
    eq(orders.createdBy, userId),
    gte(orders.createdAt, startOfDay(from, LOCAL_ZONE)),
    lt(orders.createdAt, startOfDay(to, LOCAL_ZONE)),
  );

const today = reads(PERMISSIONS.orderView, PERMISSIONS.visitView)
  .route({
    method: 'GET',
    summary:
      'A rep’s day: their orders and visits, the month against the target, and the route’s stops in order',
  })
  .input(z.object({ date: z.iso.date().optional() }))
  .output(Today)
  .handler(async ({ input, context: { tx, member } }) => {
    const date = input.date ?? dayIn(new Date(), LOCAL_ZONE);
    const tomorrow = addDays(date, 1);

    const mine = await tx
      .select({
        id: orders.id,
        number: orders.number,
        total: orders.total,
        companyId: orders.companyId,
      })
      .from(orders)
      .where(and(sold(member.userId, date, tomorrow), ne(orders.status, 'cancelled')))
      .orderBy(asc(orders.createdAt));

    const [month] = await tx
      .select({ total: sql`coalesce(sum(${orders.total}), 0)`.mapWith(Number) })
      .from(orders)
      .where(
        and(
          sold(member.userId, `${date.slice(0, 7)}-01`, nextMonth(date)),
          notInArray(orders.status, ['cancelled', 'returned']),
        ),
      );

    const visits = await tx
      .select({
        visitId: storeVisits.id,
        companyId: storeVisits.storeId,
        name: sql<string>`coalesce(${companies.primaryName}, '')`,
        address: sql<string>`coalesce(nullif(${b2bStores.address}, ''), ${companies.address}, '')`,
        plannedAt: storeVisits.plannedAt,
        status: storeVisits.status,
        checkedInAt: storeVisits.checkedInAt,
      })
      .from(storeVisits)
      .leftJoin(companies, eq(companies.id, storeVisits.storeId))
      .leftJoin(b2bStores, eq(b2bStores.companyId, storeVisits.storeId))
      .where(
        and(
          eq(storeVisits.assignedTo, member.userId),
          gte(storeVisits.plannedAt, startOfDay(date, LOCAL_ZONE)),
          lt(storeVisits.plannedAt, startOfDay(tomorrow, LOCAL_ZONE)),
        ),
      )
      .orderBy(asc(storeVisits.plannedAt), asc(storeVisits.id));

    const overdue = await overdueOf(tx, [...new Set(visits.map((visit) => visit.companyId))]);
    const orderOf = new Map(mine.map((order) => [order.companyId, order]));

    return {
      date,
      ordersCount: mine.length,
      ordersTotal: mine.reduce((sum, order) => sum + order.total, 0),
      visitsDone: visits.filter((visit) => visit.status === 'done').length,
      visitsTotal: visits.length,
      monthlyTarget: (await repOf(tx, member.userId))?.monthlyTarget ?? 0,
      monthSales: month?.total ?? 0,
      stops: visits.map((visit) => {
        const order = orderOf.get(visit.companyId);

        return {
          ...visit,
          orderId: order?.id ?? null,
          orderNumber: order?.number ?? null,
          orderTotal: order?.total ?? null,
          overdue: overdue.get(visit.companyId) ?? 0,
        };
      }),
    };
  });

const StoreRow = z.object({
  storeId: z.string(),
  companyId: z.string(),
  name: z.string(),
  registerNumber: z.string(),
  address: z.string(),
  zoneId: z.string().nullable(),
  status: z.enum(STORE_STATUSES),
  creditLimit: z.number(),
  creditDays: z.number(),
  balance: z.number(),
  overdue: z.number(),
  available: z.number(),
  alcoholLicensed: z.boolean(),
  lastOrderAt: z.date().nullable(),
});

const storesOf = (tx: Tx) => {
  const standing = tx.$with('retail_rep_standing').as(
    tx
      .select({
        companyId: creditMoves.companyId,
        balance: standingExprs(new Date()).balance.as('balance'),
        overdue: standingExprs(new Date()).overdue.as('overdue'),
      })
      .from(creditMoves)
      .groupBy(creditMoves.companyId),
  );

  const balance = sql<number>`coalesce(${standing.balance}, 0)`;
  const limit = sql<number>`round(${b2bStores.creditLimit} * 100)`;

  return tx
    .with(standing)
    .select({
      storeId: b2bStores.id,
      companyId: b2bStores.companyId,
      name: companies.primaryName,
      registerNumber: sql<string>`coalesce(nullif(${b2bStores.registerNumber}, ''), ${companies.registerNumber}, '')`,
      address: sql<string>`coalesce(nullif(${b2bStores.address}, ''), ${companies.address})`,
      zoneId: b2bStores.zoneId,
      status: b2bStores.status,
      creditLimit: limit.mapWith(Number),
      creditDays: b2bStores.creditDays,
      balance: balance.mapWith(Number),
      overdue: sql<number>`coalesce(${standing.overdue}, 0)`.mapWith(Number),
      available: sql<number>`${limit} - ${balance}`.mapWith(Number),
      alcoholLicensed: b2bStores.alcoholLicensed,
      lastOrderAt:
        sql<Date | null>`(select max(${orders.createdAt}) from ${orders} where ${orders.companyId} = ${b2bStores}.company_id)`.mapWith(
          orders.createdAt,
        ),
    })
    .from(b2bStores)
    .innerJoin(companies, eq(companies.id, b2bStores.companyId))
    .leftJoin(standing, eq(standing.companyId, b2bStores.companyId));
};

const stores = reads(PERMISSIONS.b2bView, PERMISSIONS.orderSell)
  .route({
    method: 'GET',
    summary:
      'The stores a rep serves, in their zones (a manager: all), with their credit and last order',
  })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      zoneId: z.string().optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(200),
    }),
  )
  .output(z.object({ items: z.array(StoreRow), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const zoneIds = (await repOf(tx, member.userId))?.zoneIds ?? [];
    const like = input.search ? `%${escapeLike(input.search)}%` : undefined;

    const rows = await storesOf(tx)
      .where(
        and(
          zoneIds.length > 0 ? inArray(b2bStores.zoneId, zoneIds) : undefined,
          input.zoneId ? eq(b2bStores.zoneId, input.zoneId) : undefined,
          like
            ? or(ilike(companies.primaryName, like), ilike(b2bStores.registerNumber, like))
            : undefined,
        ),
      )
      .orderBy(asc(companies.primaryName), asc(b2bStores.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

export const repDayProcedures = { today, stores };
