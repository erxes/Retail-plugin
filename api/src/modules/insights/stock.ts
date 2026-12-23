import { and, type Column, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { dayIn, LOCAL_ZONE, withinDays } from '#/days.ts';
import { orderLines, orders } from '#/db/schema.ts';
import { type PlaceStock, placeStock } from '#/modules/dashboard/stock.ts';
import { inScope, type Scope, spotsOf } from '#/modules/places/scope.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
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

/** Sales that took goods out: the till's and delivered orders, by the place each left. */
const dailySales = (tx: Tx, zone: string, scope: Scope) =>
  tx
    .select({
      branchId: orders.branchId,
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
        inScope(scope, orders.branchId),
        withinDays(orders.shippedAt, zone, WINDOW),
      ),
    )
    .groupBy(sql`1, 2, 3`);

/** What core has on hand of products at the scope's places, by branch: one place each. */
const onHand = async (tx: Tx, orgId: string, scope: Scope, productIds: string[]) => {
  const spots = new Map((await spotsOf(tx, scope)).map((spot) => [spot.branchId, spot]));

  return new Map(
    (await stockRows(orgId, productIds))
      .filter(
        (row) =>
          row.branchId !== null &&
          spots.has(row.branchId) &&
          (row.departmentId ?? null) === (spots.get(row.branchId)?.departmentId ?? null),
      )
      .map((row) => [`${row.branchId}/${row.productId}`, row.remainder ?? 0]),
  );
};

/** How long what is left of each product still on sale lasts, at the rate it sold. */
export const coverage = async (tx: Tx, orgId: string, zone: string, scope: Scope) => {
  const onSale = new Set((await listProducts(orgId)).map((product) => product.id));

  const sold = Map.groupBy(
    (await dailySales(tx, zone, scope)).filter((row) => onSale.has(row.productId)),
    (row) => `${row.branchId}/${row.productId}`,
  );

  const productIds = [
    ...new Set([...sold.values()].flatMap((rows) => rows.map((row) => row.productId))),
  ];

  if (productIds.length === 0) return [];

  const stock = await onHand(tx, orgId, scope, productIds);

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

const runouts = async (tx: Tx, orgId: string, zone: string, scope: Scope): Promise<Insight[]> =>
  (await coverage(tx, orgId, zone, scope))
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
const expiring = (stock: PlaceStock, scope: Scope): Insight[] => {
  const until = dayIn(new Date(Date.now() + EXPIRING_DAYS * DAY_MS), LOCAL_ZONE);

  const lots = stock.lots
    .filter((lot) => lot.lotNumber && lot.expiresOn && lot.count > 0 && lot.expiresOn < until)
    .toSorted((one, other) => (one.expiresOn ?? '').localeCompare(other.expiresOn ?? ''));

  const [first] = lots;

  if (!first?.expiresOn) return [];

  const days = Math.ceil((Date.parse(`${first.expiresOn}T00:00:00Z`) - Date.now()) / DAY_MS);

  return [
    insightOf({
      subject: scope.branchId ?? 'all',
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
  scope: Scope,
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

  const unsold = stock.rows.filter((row) => row.units > 0 && !recent.has(row.productId));

  const before = await stockAsOf(
    orgId,
    unsold.map((row) => row.productId),
    await spotsOf(tx, scope),
    new Date(Date.now() - SLOW_DAYS * DAY_MS),
  );

  const rows = unsold.filter((row) => before(row.productId) > 0);
  const [first] = rows;

  if (!first) return [];

  return [
    insightOf({
      subject: scope.branchId ?? 'all',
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

export const stockInsights = async (tx: Tx, orgId: string, zone: string, scope: Scope) => {
  const stock = await placeStock(tx, orgId, scope);

  return [
    ...(await runouts(tx, orgId, zone, scope)),
    ...expiring(stock, scope),
    ...(await slowMovers(tx, { orgId, stock }, scope)),
  ];
};
