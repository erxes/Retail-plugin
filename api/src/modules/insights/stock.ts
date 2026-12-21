import { and, type Column, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { dayIn, LOCAL_ZONE, withinDays } from '#/days.ts';
import { orderLines, orders } from '#/db/schema.ts';
import { type PlaceStock, placeStock } from '#/modules/dashboard/stock.ts';
import { branchesWithin, withinPlace } from '#/modules/places/leaves.ts';
import { lineGate } from '#/modules/selling/rows.ts';
import { stockAsOf, stockRows } from '#/modules/stock/core.ts';
import { type Insight, insightOf } from './schemas.ts';

/** Order kinds that sell goods to buyers. */
const SALE_KINDS: ('pos' | 'rep' | 'portal')[] = ['pos', 'rep', 'portal'];

const WINDOW = 14;

const RUNOUT_DAYS = 7;

const CRITICAL_DAYS = 3;

const EXPIRING_DAYS = 7;

const SLOW_DAYS = 30;

const DAY_MS = 86_400_000;

const daysAgo = (column: Column, zone: string) =>
  sql<number>`((now() at time zone ${zone})::date - (${column} at time zone ${zone})::date)`.mapWith(
    Number,
  );

const seriesOf = (rows: { daysAgo: number; value: number }[]) => {
  const series = Array.from({ length: WINDOW }, () => 0);

  for (const row of rows) {
    const index = WINDOW - 1 - row.daysAgo;

    if (index >= 0 && index < WINDOW) series[index] = (series[index] ?? 0) + row.value;
  }

  return series;
};

/** Sales that took goods out: the till's and delivered orders, by the gate each line left. */
const dailySales = (tx: Tx, zone: string, branchId?: string) => {
  const gate = lineGate(orders.branchId);

  return tx
    .select({
      branchId: gate,
      productId: orderLines.productId,
      daysAgo: daysAgo(orders.shippedAt, zone),
      value: sql`sum(${orderLines.quantity})`.mapWith(Number),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        inArray(orders.kind, SALE_KINDS),
        inArray(orders.status, ['shipped', 'delivered']),
        branchId ? withinPlace(gate, branchId) : undefined,
        withinDays(orders.shippedAt, zone, WINDOW),
      ),
    )
    .groupBy(sql`1, 2, 3`);
};

/** What core has on hand of products, by place. */
const onHand = async (orgId: string, productIds: string[]) =>
  new Map(
    (await stockRows(orgId, productIds)).map((row) => [
      `${row.branchId}/${row.productId}`,
      row.remainder ?? 0,
    ]),
  );

export const coverage = async (tx: Tx, orgId: string, zone: string, branchId?: string) => {
  const sold = Map.groupBy(
    await dailySales(tx, zone, branchId),
    (row) => `${row.branchId}/${row.productId}`,
  );

  const productIds = [
    ...new Set([...sold.values()].flatMap((rows) => rows.map((row) => row.productId))),
  ];

  if (productIds.length === 0) return [];

  const stock = await onHand(orgId, productIds);

  return [...sold]
    .flatMap(([key, rows]) => {
      const first = rows[0];
      const series = seriesOf(rows);
      const perDay = series.reduce((sum, units) => sum + units, 0) / WINDOW;
      const left = stock.get(key) ?? 0;

      if (!first || perDay <= 0) return [];

      return [
        {
          key,
          branchId: first.branchId,
          productId: first.productId,
          onHand: left,
          perDay: Math.round(perDay * 100) / 100,
          days: Math.floor((Math.max(0, left) / perDay) * 10) / 10,
          series,
        },
      ];
    })
    .toSorted((a, b) => a.days - b.days);
};

const runouts = async (
  tx: Tx,
  orgId: string,
  zone: string,
  branchId?: string,
): Promise<Insight[]> =>
  (await coverage(tx, orgId, zone, branchId))
    .filter((row) => row.days < RUNOUT_DAYS)
    .slice(0, 5)
    .map((row) =>
      insightOf({
        subject: row.key,
        level: row.days < CRITICAL_DAYS ? 2 : 1,
        kind: 'runout',
        severity: row.days < CRITICAL_DAYS ? 'critical' : 'warning',
        value: row.days,
        count: row.onHand,
        branchId: row.branchId,
        productId: row.productId,
        series: row.series,
      }),
    );

/** Lots that expire within a week, or have, with stock left. */
const expiring = (stock: PlaceStock, branchId?: string): Insight[] => {
  const until = dayIn(new Date(Date.now() + EXPIRING_DAYS * DAY_MS), LOCAL_ZONE);

  const lots = stock.lots
    .filter((lot) => lot.lotNumber && lot.expiresOn && lot.count > 0 && lot.expiresOn < until)
    .toSorted((one, other) => (one.expiresOn ?? '').localeCompare(other.expiresOn ?? ''));

  const [first] = lots;

  if (!first?.expiresOn) return [];

  const days = Math.ceil((Date.parse(`${first.expiresOn}T00:00:00Z`) - Date.now()) / DAY_MS);

  return [
    insightOf({
      subject: branchId ?? 'all',
      level: (days <= 0 ? 1000 : 0) + lots.length,
      kind: 'expiring_lots',
      severity: days <= 0 ? 'critical' : 'warning',
      value: days,
      count: lots.length,
      branchId: first.branchId,
      productId: first.productId,
    }),
  ];
};

/** Goods on hand for 30 days and more that sold nothing in them. */
const slowMovers = async (
  tx: Tx,
  { orgId, stock }: { orgId: string; stock: PlaceStock },
  branchId?: string,
): Promise<Insight[]> => {
  const recent = new Set(
    (
      await tx
        .selectDistinct({ productId: orderLines.productId })
        .from(orderLines)
        .innerJoin(orders, eq(orders.id, orderLines.orderId))
        .where(
          and(
            inArray(orders.kind, SALE_KINDS),
            isNotNull(orders.shippedAt),
            sql`${orders.shippedAt} >= now() - make_interval(days => ${SLOW_DAYS})`,
          ),
        )
    ).map((row) => row.productId),
  );

  const unsold = stock.rows.filter((row) => (row.remainder ?? 0) > 0 && !recent.has(row.productId));

  const before = await stockAsOf(
    orgId,
    unsold.map((row) => row.productId),
    branchId ? await branchesWithin(tx, branchId) : undefined,
    new Date(Date.now() - SLOW_DAYS * DAY_MS),
  );

  const rows = unsold.filter((row) => before(row.productId) > 0);
  const [first] = rows;

  if (!first) return [];

  return [
    insightOf({
      subject: branchId ?? 'all',
      level: rows.length,
      kind: 'slow_movers',
      severity: 'info',
      value: SLOW_DAYS,
      count: rows.length,
      branchId: first.branchId,
      productId: first.productId,
    }),
  ];
};

export const stockInsights = async (tx: Tx, orgId: string, zone: string, branchId?: string) => {
  const stock = await placeStock(tx, orgId, branchId);

  return [
    ...(await runouts(tx, orgId, zone, branchId)),
    ...expiring(stock, branchId),
    ...(await slowMovers(tx, { orgId, stock }, branchId)),
  ];
};
