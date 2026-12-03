import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { STOCK_KINDS } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import {
  dueRules,
  expiringLots,
  movesByDay,
  recentDocuments,
  stockByBranch,
  stockTotals,
  topProducts,
} from './stock.ts';
import { held, pendingStores, purchases, visitsToday } from './work.ts';

const Visits = z.object({ planned: z.number(), inProgress: z.number(), done: z.number() });

const Summary = z.object({
  toReorder: z.number(),
  belowZero: z.number(),
  expiring: z.number(),
  heldOrders: z.number(),
  awaited: z.number().nullable(),
  openVisits: z.number().nullable(),
  pendingStores: z.number().nullable(),
});

const summary = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'Counts of what needs a look, for the sidebar' })
  .input(z.object({}).optional())
  .output(Summary)
  .handler(async ({ context: { tx, member } }) => {
    const stock = await stockTotals(tx);
    const due = await dueRules(tx);
    const lots = await expiringLots(tx);
    const visits = member.can(PERMISSIONS.visitView) ? await visitsToday(tx) : null;

    return {
      toReorder: due.count,
      belowZero: stock.belowZero,
      expiring: lots.expired + lots.soon,
      heldOrders: (await held(tx)).orders,
      awaited: member.can(PERMISSIONS.purchaseView) ? (await purchases(tx)).awaited : null,
      openVisits: visits ? visits.planned + visits.inProgress : null,
      pendingStores: member.can(PERMISSIONS.b2bView) ? await pendingStores(tx) : null,
    };
  });

const Overview = z.object({
  stock: z.object({
    value: z.number(),
    units: z.number(),
    inStock: z.number(),
    belowZero: z.number(),
  }),
  branches: z.array(z.object({ branchId: z.string(), value: z.number(), units: z.number() })),
  products: z.array(z.object({ productId: z.string(), quantity: z.number(), value: z.number() })),
  reorder: z.object({
    count: z.number(),
    rules: z.array(
      z.object({
        id: z.string(),
        productId: z.string(),
        branchId: z.string(),
        available: z.number(),
        minQuantity: z.number(),
        toOrder: z.number(),
      }),
    ),
  }),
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
  purchases: z
    .object({
      drafts: z.number(),
      awaited: z.number(),
      overdue: z.number(),
      value: z.number(),
      orders: z.array(
        z.object({
          id: z.string(),
          number: z.string(),
          supplierId: z.string(),
          branchId: z.string(),
          expectedAt: z.date().nullable(),
          value: z.number(),
        }),
      ),
    })
    .nullable(),
  visits: Visits.nullable(),
});

const overview = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'Stock, reorders, lots, moves, deliveries and visits' })
  .input(z.object({ branchId: z.string().optional() }).optional())
  .output(Overview)
  .handler(async ({ input, context: { tx, member } }) => {
    const branchId = input?.branchId;

    return {
      stock: await stockTotals(tx, branchId),
      branches: await stockByBranch(tx),
      products: await topProducts(tx, branchId),
      reorder: await dueRules(tx, branchId),
      held: await held(tx, branchId),
      lots: await expiringLots(tx, branchId),
      days: await movesByDay(tx, branchId),
      documents: await recentDocuments(tx, branchId),
      purchases: member.can(PERMISSIONS.purchaseView) ? await purchases(tx, branchId) : null,
      visits: member.can(PERMISSIONS.visitView) ? await visitsToday(tx) : null,
    };
  });

export const dashboardProcedures = { summary, overview };
