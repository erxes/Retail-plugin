import { and, desc, eq, gte, inArray, lt, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { stockDocuments, stockMoves } from '#/db/schema.ts';
import { inBranch } from '#/modules/dashboard/stock.ts';

export interface Period {
  from: SQL;
  to: SQL;
}

export const periodOf = (month: string): Period => ({
  from: sql`${`${month}-01`}::date::timestamptz`,
  to: sql`(${`${month}-01`}::date + interval '1 month')::timestamptz`,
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

const outUnits = sql`coalesce(-sum(${stockMoves.quantity}), 0)`.mapWith(Number);

const outValue = sql`coalesce(-sum(${stockMoves.quantity} * ${stockMoves.unitCost}), 0)`.mapWith(
  Number,
);

type Kind = (typeof stockDocuments.kind.enumValues)[number];

const movesOf = (kinds: Kind[], period: Period, branchId?: string, more?: SQL) =>
  and(
    inArray(stockDocuments.kind, kinds),
    gte(stockMoves.movedAt, period.from),
    lt(stockMoves.movedAt, period.to),
    inBranch(stockMoves.branchId, branchId),
    more,
  );

const ofDocument = eq(stockDocuments.id, stockMoves.documentId);

export const issued = async (tx: Tx, period: Period, branchId?: string) => {
  const source = sql<string>`coalesce(${stockDocuments.referenceType}, 'manual')`;

  const rows = await tx
    .select({ source, units: outUnits, value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(['issue'], period, branchId))
    .groupBy(source);

  const valueOf = (name: string) => rows.find((row) => row.source === name)?.value ?? 0;
  const value = rows.reduce((sum, row) => sum + row.value, 0);

  return {
    units: rows.reduce((sum, row) => sum + row.units, 0),
    value,
    pos: valueOf('sales.pos_order'),
    deals: valueOf('sales.deal'),
    manual: value - valueOf('sales.pos_order') - valueOf('sales.deal'),
  };
};

export const received = async (tx: Tx, period: Period, branchId?: string) => {
  const [row] = await tx
    .select({
      value: sql`coalesce(sum(${stockMoves.quantity} * ${stockMoves.unitCost}), 0)`.mapWith(Number),
      orders: sql`count(distinct ${stockDocuments.referenceId})`.mapWith(Number),
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(
      movesOf(
        ['receipt'],
        period,
        branchId,
        eq(stockDocuments.referenceType, 'retail.purchase_order'),
      ),
    );

  return row ?? { value: 0, orders: 0 };
};

export const shrinkage = async (tx: Tx, period: Period, branchId?: string) => {
  const [row] = await tx
    .select({ value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(['adjustment', 'count'], period, branchId, lt(stockMoves.quantity, 0)));

  return row?.value ?? 0;
};

export const topProducts = (tx: Tx, period: Period, branchId?: string) =>
  tx
    .select({ productId: stockMoves.productId, units: outUnits, value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(['issue'], period, branchId))
    .groupBy(stockMoves.productId)
    .orderBy(desc(outUnits))
    .limit(TOP);

export const weeklyIssued = async (tx: Tx, month: string, branchId?: string) => {
  const weeks = weeksOf(month);
  const week = sql<string>`to_char(date_trunc('week', ${stockMoves.movedAt}), 'YYYY-MM-DD')`;

  const from = sql`${weeks[0] ?? `${month}-01`}::date::timestamptz`;

  const rows = await tx
    .select({ week, value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(['issue'], { from, to: periodOf(month).to }, branchId))
    .groupBy(week);

  const values = new Map(rows.map((row) => [row.week, row.value]));

  return weeks.map((day) => ({ week: day, value: values.get(day) ?? 0 }));
};
