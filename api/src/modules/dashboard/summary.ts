import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { STOCK_KINDS } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { TimeZone } from '#/days.ts';
import { dailySales, salesByBranch } from './sales.ts';
import {
  CHART_DAYS,
  expiringLots,
  movesByDay,
  placeStock,
  recentDocuments,
  stockByBranch,
  stockTotals,
  topProducts,
} from './stock.ts';
import { creditTotals } from '#/modules/credit/accounts.ts';
import { held, openReturns, pendingStores, visitsToday } from './work.ts';

const Visits = z.object({ planned: z.number(), inProgress: z.number(), done: z.number() });

const Summary = z.object({
  belowZero: z.number().nullable(),
  expiring: z.number().nullable(),
  heldOrders: z.number().nullable(),
  openVisits: z.number().nullable(),
  pendingStores: z.number().nullable(),
  overdueCompanies: z.number().nullable(),
  openReturns: z.number().nullable(),
});

const stockCounts = async (tx: Tx, orgId: string) => {
  const stock = await placeStock(tx, orgId);
  const lots = expiringLots(stock);

  return {
    belowZero: stockTotals(stock).belowZero,
    expiring: lots.expired + lots.soon,
    heldOrders: (await held(tx)).orders,
  };
};

const NO_STOCK = { belowZero: null, expiring: null, heldOrders: null };

const summary = reads(...Object.values(PERMISSIONS))
  .route({ method: 'GET', summary: 'Counts of what needs a look, for the sidebar' })
  .input(z.object({ timeZone: TimeZone.default('UTC') }).default({ timeZone: 'UTC' }))
  .output(Summary)
  .handler(async ({ input: { timeZone }, context: { tx, member } }) => {
    const visits = member.can(PERMISSIONS.visitView) ? await visitsToday(tx, timeZone) : null;

    return {
      ...(member.can(PERMISSIONS.stockView) ? await stockCounts(tx, member.orgId) : NO_STOCK),
      openVisits: visits ? visits.planned + visits.inProgress : null,
      pendingStores: member.can(PERMISSIONS.b2bView) ? await pendingStores(tx) : null,
      overdueCompanies: member.can(PERMISSIONS.creditView)
        ? (await creditTotals(tx)).overdueCompanies
        : null,
      openReturns: member.can(PERMISSIONS.orderView) ? await openReturns(tx) : null,
    };
  });

const Overview = z.object({
  stock: z.object({ units: z.number(), inStock: z.number(), belowZero: z.number() }),
  branches: z.array(z.object({ branchId: z.string(), units: z.number() })),
  products: z.array(z.object({ productId: z.string(), quantity: z.number() })),
  held: z.object({ quantity: z.number(), orders: z.number() }),
  lots: z.object({
    expired: z.number(),
    soon: z.number(),
    lots: z.array(
      z.object({
        productId: z.string(),
        branchId: z.string(),
        lotNumber: z.string(),
        expiresAt: z.date(),
        quantity: z.number(),
      }),
    ),
  }),
  days: z.array(z.object({ day: z.string(), in: z.number(), out: z.number() })),
  documents: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      kind: z.enum(STOCK_KINDS),
      branchId: z.string(),
      postedAt: z.date().nullable(),
    }),
  ),
  visits: Visits.nullable(),
  sales: z
    .object({
      days: z.array(z.object({ day: z.string(), amount: z.number(), orders: z.number() })),
      branches: z.array(z.object({ branchId: z.string(), amount: z.number(), orders: z.number() })),
      openReturns: z.number(),
    })
    .nullable(),
});

const overview = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'Sales, stock, lots, moves and visits' })
  .input(
    z
      .object({ branchId: z.string().optional(), timeZone: TimeZone.default('UTC') })
      .default({ timeZone: 'UTC' }),
  )
  .output(Overview)
  .handler(async ({ input: { branchId, timeZone }, context: { tx, member } }) => {
    const stock = await placeStock(tx, member.orgId, branchId);
    const everywhere = branchId ? await placeStock(tx, member.orgId) : stock;

    return {
      stock: stockTotals(stock),
      branches: stockByBranch(everywhere),
      products: topProducts(stock),
      held: await held(tx, branchId),
      lots: expiringLots(stock),
      days: await movesByDay(tx, timeZone, branchId),
      documents: await recentDocuments(tx, branchId),
      visits: member.can(PERMISSIONS.visitView) ? await visitsToday(tx, timeZone) : null,
      sales: member.can(PERMISSIONS.orderView)
        ? {
            days: await dailySales(tx, timeZone, CHART_DAYS, branchId),
            branches: branchId ? [] : await salesByBranch(tx, timeZone, 1),
            openReturns: await openReturns(tx, branchId),
          }
        : null,
    };
  });

export const dashboardProcedures = { summary, overview };
