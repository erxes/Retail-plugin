import { and, desc, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { dayIn, lastDays, LOCAL_ZONE, momentIn } from '#/days.ts';
import { stockDocuments } from '#/db/schema.ts';
import { branchesWithin, inPlace } from '#/modules/places/leaves.ts';
import { listProducts } from '#/modules/products/core.ts';
import { lotsOf, stockRows } from '#/modules/stock/core.ts';
import { flowsOf } from '#/modules/stock/flows.ts';

const EXPIRING_DAYS = 30;

export const CHART_DAYS = 14;

const TOP = 6;

const DAY_MS = 86_400_000;

/** Core's stock of retail's products, over a place and its gates or every place. */
export const placeStock = async (tx: Tx, orgId: string, branchId?: string) => {
  const ids = (await listProducts(orgId, {})).map((product) => product.id);
  const within = branchId ? new Set(await branchesWithin(tx, branchId)) : undefined;

  const inside = (one: { branchId: string | null }) =>
    one.branchId !== null && (!within || within.has(one.branchId));

  return {
    rows: (await stockRows(orgId, ids)).filter(inside),
    lots: (await lotsOf(orgId, ids)).filter(inside),
  };
};

export type PlaceStock = Awaited<ReturnType<typeof placeStock>>;

const unitsOf = (rows: PlaceStock['rows']) =>
  rows.reduce((sum, row) => sum + Math.max(row.remainder ?? 0, 0), 0);

export const stockTotals = ({ rows }: PlaceStock) => ({
  units: unitsOf(rows),
  inStock: rows.filter((row) => (row.remainder ?? 0) > 0).length,
  belowZero: rows.filter((row) => (row.remainder ?? 0) < 0).length,
});

export const stockByBranch = ({ rows }: PlaceStock) =>
  [...Map.groupBy(rows, (row) => row.branchId ?? '')]
    .map(([branchId, same]) => ({ branchId, units: unitsOf(same) }))
    .toSorted((one, other) => other.units - one.units)
    .slice(0, 8);

export const topProducts = ({ rows }: PlaceStock) =>
  [...Map.groupBy(rows, (row) => row.productId)]
    .map(([productId, same]) => ({ productId, quantity: unitsOf(same) }))
    .filter((product) => product.quantity > 0)
    .toSorted((one, other) => other.quantity - one.quantity)
    .slice(0, TOP);

/** Lots with stock that expire within 30 days, or have: how many of each, and the first few. */
export const expiringLots = ({ lots }: PlaceStock) => {
  const today = dayIn(new Date(), LOCAL_ZONE);
  const until = dayIn(new Date(Date.now() + EXPIRING_DAYS * DAY_MS), LOCAL_ZONE);

  const near = lots
    .flatMap((lot) =>
      lot.lotNumber && lot.expiresOn && lot.branchId && lot.count > 0 && lot.expiresOn < until
        ? [
            {
              productId: lot.productId,
              branchId: lot.branchId,
              lotNumber: lot.lotNumber,
              expiresOn: lot.expiresOn,
              quantity: lot.count,
            },
          ]
        : [],
    )
    .toSorted((one, other) => one.expiresOn.localeCompare(other.expiresOn));

  return {
    expired: near.filter((lot) => lot.expiresOn < today).length,
    soon: near.filter((lot) => lot.expiresOn >= today).length,
    lots: near
      .slice(0, TOP)
      .map(({ expiresOn, ...lot }) => ({ ...lot, expiresAt: new Date(`${expiresOn}T00:00:00Z`) })),
  };
};

/** Units in and out each of the last 14 days, from retail's own records. */
export const movesByDay = async (tx: Tx, zone: string, branchId?: string) => {
  const days = lastDays(zone, CHART_DAYS);
  const from = momentIn(days[0] ?? dayIn(new Date(), zone), 0, zone);
  const flows = await flowsOf(tx, { from, to: new Date() }, zone, branchId);

  return days.map((day) => {
    const of = flows.filter((flow) => flow.day === day);

    return {
      day,
      in: of.filter((flow) => flow.quantity > 0).reduce((sum, flow) => sum + flow.quantity, 0),
      out: -of.filter((flow) => flow.quantity < 0).reduce((sum, flow) => sum + flow.quantity, 0),
    };
  });
};

export const recentDocuments = (tx: Tx, branchId?: string) =>
  tx
    .select({
      id: stockDocuments.id,
      number: stockDocuments.number,
      kind: stockDocuments.kind,
      branchId: stockDocuments.branchId,
      postedAt: sql<Date>`${stockDocuments.postedAt}`.mapWith(stockDocuments.postedAt),
    })
    .from(stockDocuments)
    .where(and(inPlace(stockDocuments.branchId, branchId), eq(stockDocuments.status, 'posted')))
    .orderBy(desc(stockDocuments.postedAt))
    .limit(TOP);
