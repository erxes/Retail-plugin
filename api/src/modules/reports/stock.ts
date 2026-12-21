import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { momentIn } from '#/days.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { type Flow, type FlowSource, flowsOf, type Period } from '#/modules/stock/flows.ts';

export type { Period };

const nextMonth = (month: string) => {
  const [year = 1970, number = 1] = month.split('-').map(Number);

  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
};

export const periodOf = (month: string, zone: string): Period => ({
  from: momentIn(`${month}-01`, 0, zone),
  to: momentIn(`${nextMonth(month)}-01`, 0, zone),
});

export const monthBefore = (month: string) => {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  const day = new Date(Date.UTC(year, number - 2, 1));

  return day.toISOString().slice(0, 7);
};

const TOP = 5;

const WEEKS = 12;

const DAY_MS = 86_400_000;

const weeksOf = (month: string) => {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0));
  const lastMonday = lastDay.getTime() - ((lastDay.getUTCDay() + 6) % 7) * DAY_MS;

  return Array.from({ length: WEEKS }, (_, index) =>
    new Date(lastMonday - (WEEKS - 1 - index) * 7 * DAY_MS).toISOString().slice(0, 10),
  );
};

/** What went out to buyers: sales, and issues that are no transfer. */
const OUT: FlowSource[] = ['pos', 'orders', 'issue'];

const outOf = (flows: Flow[], sources = OUT) =>
  flows
    .filter((flow) => sources.includes(flow.source))
    .reduce((sum, flow) => sum - flow.quantity, 0);

/** Units that went out in a period: at the till, on delivered orders, and on other issues. */
export const issued = async (tx: Tx, period: Period, zone: string, branchId?: string) => {
  const flows = await flowsOf(tx, period, zone, branchId);

  return {
    units: outOf(flows),
    pos: outOf(flows, ['pos']),
    deals: outOf(flows, ['orders']),
    manual: outOf(flows, ['issue']),
  };
};

/** What came in on receipts in a period: their count and what they cost, as they say. */
export const received = async (tx: Tx, period: Period, branchId?: string) => {
  const [row] = await tx
    .select({
      value: sql`coalesce(sum(${stockLines.quantity} * ${stockLines.unitCost}), 0)`.mapWith(Number),
      receipts: sql`count(distinct ${stockDocuments.id})`.mapWith(Number),
    })
    .from(stockLines)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockLines.documentId))
    .where(
      and(
        eq(stockDocuments.kind, 'receipt'),
        eq(stockDocuments.status, 'posted'),
        gte(stockDocuments.documentDate, period.from),
        lt(stockDocuments.documentDate, period.to),
        inPlace(stockDocuments.branchId, branchId),
      ),
    );

  return row ?? { value: 0, receipts: 0 };
};

/** Units lost in a period: acts and counts that took stock down. */
export const shrinkage = async (tx: Tx, period: Period, zone: string, branchId?: string) =>
  (await flowsOf(tx, period, zone, branchId))
    .filter(
      (flow) => (flow.source === 'adjustment' || flow.source === 'count') && flow.quantity < 0,
    )
    .reduce((sum, flow) => sum - flow.quantity, 0);

/** The products most taken out in a period, by units. */
export const topProducts = async (tx: Tx, period: Period, zone: string, branchId?: string) =>
  [...Map.groupBy(await flowsOf(tx, period, zone, branchId), (flow) => flow.productId)]
    .map(([productId, flows]) => ({ productId, units: outOf(flows) }))
    .filter((product) => product.units !== 0)
    .toSorted((one, other) => other.units - one.units)
    .slice(0, TOP);

/** Units out each week of the twelve to a month's last. */
export const weeklyIssued = async (tx: Tx, month: string, zone: string, branchId?: string) => {
  const weeks = weeksOf(month);
  const from = momentIn(weeks[0] ?? `${month}-01`, 0, zone);
  const flows = await flowsOf(tx, { from, to: periodOf(month, zone).to }, zone, branchId);

  const weekOf = (day: string) => weeks.findLast((week) => week <= day) ?? weeks[0] ?? day;

  const units = new Map<string, number>();

  for (const flow of flows.filter((one) => OUT.includes(one.source)))
    units.set(weekOf(flow.day), (units.get(weekOf(flow.day)) ?? 0) - flow.quantity);

  return weeks.map((week) => ({ week, units: units.get(week) ?? 0 }));
};
