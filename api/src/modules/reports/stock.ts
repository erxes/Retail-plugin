import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { startOfDay } from '#/days.ts';
import { stockDocuments, stockMoves } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { SALE_REFERENCES, TRANSFER_REFERENCE } from '#/modules/selling/sync.ts';

export interface Period {
  from: SQL;
  to: SQL;
}

export const periodOf = (month: string, zone: string): Period => ({
  from: startOfDay(`${month}-01`, zone),
  to: sql`((${`${month}-01`}::date + interval '1 month')::date)::timestamp at time zone ${zone}`,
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

const goingOut = sql`((${stockDocuments.kind} = 'issue' and ${stockDocuments.referenceType} is distinct from ${TRANSFER_REFERENCE}) or ${inArray(stockDocuments.referenceType, SALE_REFERENCES)})`;

const movesOf = (kinds: Kind[] | SQL, period: Period, branchId?: string, more?: SQL) =>
  and(
    Array.isArray(kinds) ? inArray(stockDocuments.kind, kinds) : kinds,
    gte(stockMoves.movedAt, period.from),
    lt(stockMoves.movedAt, period.to),
    inPlace(stockMoves.branchId, branchId),
    more,
  );

export const ofDocument = eq(stockDocuments.id, stockMoves.documentId);

export const issued = async (tx: Tx, period: Period, branchId?: string) => {
  const source = sql<string>`coalesce(${stockDocuments.referenceType}, 'manual')`;

  const rows = await tx
    .select({ source, units: outUnits, value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(goingOut, period, branchId))
    .groupBy(source);

  const valueOf = (names: string[]) =>
    rows.filter((row) => names.includes(row.source)).reduce((sum, row) => sum + row.value, 0);

  const [pos = '', ...delivered] = SALE_REFERENCES;
  const value = rows.reduce((sum, row) => sum + row.value, 0);

  return {
    units: rows.reduce((sum, row) => sum + row.units, 0),
    value,
    pos: valueOf([pos]),
    deals: valueOf(delivered),
    manual: value - valueOf(SALE_REFERENCES),
  };
};

export const received = async (tx: Tx, period: Period, branchId?: string) => {
  const [row] = await tx
    .select({
      value: sql`coalesce(sum(${stockMoves.quantity} * ${stockMoves.unitCost}), 0)`.mapWith(Number),
      receipts: sql`count(distinct ${stockDocuments.id})`.mapWith(Number),
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(
      movesOf(
        ['receipt'],
        period,
        branchId,
        or(
          isNull(stockDocuments.referenceType),
          notInArray(stockDocuments.referenceType, [...SALE_REFERENCES, TRANSFER_REFERENCE]),
        ),
      ),
    );

  return row ?? { value: 0, receipts: 0 };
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
    .where(movesOf(goingOut, period, branchId))
    .groupBy(stockMoves.productId)
    .having(sql`${outUnits} <> 0`)
    .orderBy(desc(outUnits))
    .limit(TOP);

export const weeklyIssued = async (tx: Tx, month: string, zone: string, branchId?: string) => {
  const weeks = weeksOf(month);
  const week = sql<string>`to_char(date_trunc('week', ${stockMoves.movedAt} at time zone ${zone}), 'YYYY-MM-DD')`;

  const from = startOfDay(weeks[0] ?? `${month}-01`, zone);

  const rows = await tx
    .select({ week, value: outValue })
    .from(stockMoves)
    .innerJoin(stockDocuments, ofDocument)
    .where(movesOf(goingOut, { from, to: periodOf(month, zone).to }, branchId))
    .groupBy(sql`1`);

  const values = new Map(rows.map((row) => [row.week, row.value]));

  return weeks.map((day) => ({ week: day, value: values.get(day) ?? 0 }));
};
