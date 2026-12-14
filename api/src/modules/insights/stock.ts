import { and, asc, type Column, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { withinDays } from '#/days.ts';
import { stockDocuments, stockMoves } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { SALE_REFERENCES } from '#/modules/selling/sync.ts';
import { quantitySum, valueSum } from '#/modules/stock/ledger.ts';
import { toMinor } from '#/money.ts';
import { type Insight, insightOf } from './schemas.ts';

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

const fromSales = and(
  eq(stockDocuments.id, stockMoves.documentId),
  inArray(stockDocuments.referenceType, SALE_REFERENCES),
);

const dailySales = (tx: Tx, zone: string, branchId?: string) =>
  tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      daysAgo: daysAgo(stockMoves.movedAt, zone),
      value: sql`-sum(${stockMoves.quantity})`.mapWith(Number),
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, fromSales)
    .where(
      and(inPlace(stockMoves.branchId, branchId), withinDays(stockMoves.movedAt, zone, WINDOW)),
    )
    .groupBy(sql`1, 2, 3`);

const onHand = async (tx: Tx, productIds: string[], branchId?: string) => {
  const rows = await tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      quantity: quantitySum,
    })
    .from(stockMoves)
    .where(and(inPlace(stockMoves.branchId, branchId), inArray(stockMoves.productId, productIds)))
    .groupBy(stockMoves.branchId, stockMoves.productId);

  return new Map(rows.map((row) => [`${row.branchId}/${row.productId}`, row.quantity]));
};

export const coverage = async (tx: Tx, zone: string, branchId?: string) => {
  const sold = Map.groupBy(
    await dailySales(tx, zone, branchId),
    (row) => `${row.branchId}/${row.productId}`,
  );

  const productIds = [
    ...new Set([...sold.values()].flatMap((rows) => rows.map((row) => row.productId))),
  ];

  if (productIds.length === 0) return [];

  const stock = await onHand(tx, productIds, branchId);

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

const runouts = async (tx: Tx, zone: string, branchId?: string): Promise<Insight[]> =>
  (await coverage(tx, zone, branchId))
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

const expiring = async (tx: Tx, branchId?: string): Promise<Insight[]> => {
  const lots = await tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      expiresAt: stockMoves.expiresAt,
      quantity: quantitySum,
      value: valueSum,
    })
    .from(stockMoves)
    .where(
      and(
        inPlace(stockMoves.branchId, branchId),
        isNotNull(stockMoves.lotNumber),
        sql`${stockMoves.expiresAt} < now() + make_interval(days => ${EXPIRING_DAYS})`,
      ),
    )
    .groupBy(stockMoves.branchId, stockMoves.productId, stockMoves.lotNumber, stockMoves.expiresAt)
    .having(sql`sum(${stockMoves.quantity}) > 0`)
    .orderBy(asc(stockMoves.expiresAt));

  const [first] = lots;

  if (!first?.expiresAt) return [];

  const days = Math.ceil((first.expiresAt.getTime() - Date.now()) / DAY_MS);

  return [
    insightOf({
      subject: branchId ?? 'all',
      level: (days <= 0 ? 1000 : 0) + lots.length,
      kind: 'expiring_lots',
      severity: days <= 0 ? 'critical' : 'warning',
      value: days,
      count: lots.length,
      amount: toMinor(lots.reduce((sum, lot) => sum + lot.value, 0)),
      branchId: first.branchId,
      productId: first.productId,
    }),
  ];
};

const slowMovers = async (tx: Tx, branchId?: string): Promise<Insight[]> => {
  const recentSale = sql`${stockMoves.movedAt} >= now() - make_interval(days => ${SLOW_DAYS}) and ${stockDocuments.referenceType} in (${sql.join(
    SALE_REFERENCES.map((type) => sql`${type}`),
    sql`, `,
  )})`;

  const rows = await tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      value: valueSum,
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockMoves.documentId))
    .where(inPlace(stockMoves.branchId, branchId))
    .groupBy(stockMoves.branchId, stockMoves.productId)
    .having(
      and(
        sql`sum(${stockMoves.quantity}) > 0`,
        sql`min(${stockMoves.movedAt}) < now() - make_interval(days => ${SLOW_DAYS})`,
        sql`count(*) filter (where ${recentSale}) = 0`,
      ),
    )
    .orderBy(desc(valueSum));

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
      amount: toMinor(rows.reduce((sum, row) => sum + row.value, 0)),
      branchId: first.branchId,
      productId: first.productId,
    }),
  ];
};

export const stockInsights = async (tx: Tx, zone: string, branchId?: string) => [
  ...(await runouts(tx, zone, branchId)),
  ...(await expiring(tx, branchId)),
  ...(await slowMovers(tx, branchId)),
];
