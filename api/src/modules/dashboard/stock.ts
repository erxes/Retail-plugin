import { and, asc, type Column, desc, eq, gt, isNotNull, lt, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { lastDays, localDay, withinDays } from '#/days.ts';
import { stockDocuments, stockLevels, stockMoves } from '#/db/schema.ts';
import { levelColumns } from '#/modules/replenishment/levels.ts';
import { quantitySum, valueSum } from '#/modules/stock/ledger.ts';

const EXPIRING_DAYS = 30;

export const CHART_DAYS = 14;

const TOP = 6;

export const inBranch = (column: Column, branchId?: string) =>
  branchId ? eq(column, branchId) : undefined;

const balances = (tx: Tx, branchId?: string) =>
  tx
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      quantity: quantitySum.as('quantity'),
      value: valueSum.as('value'),
    })
    .from(stockMoves)
    .where(inBranch(stockMoves.branchId, branchId))
    .groupBy(stockMoves.productId, stockMoves.branchId)
    .as('balance');

const positive = (expr: SQL | SQL.Aliased, quantity: SQL.Aliased) =>
  sql`coalesce(sum(${expr}) filter (where ${quantity} > 0), 0)`.mapWith(Number);

export const stockTotals = async (tx: Tx, branchId?: string) => {
  const balance = balances(tx, branchId);

  const [row] = await tx
    .select({
      value: positive(balance.value, balance.quantity),
      units: positive(balance.quantity, balance.quantity),
      inStock: sql`count(*) filter (where ${balance.quantity} > 0)`.mapWith(Number),
      belowZero: sql`count(*) filter (where ${balance.quantity} < 0)`.mapWith(Number),
    })
    .from(balance);

  return row ?? { value: 0, units: 0, inStock: 0, belowZero: 0 };
};

export const stockByBranch = (tx: Tx) => {
  const balance = balances(tx);

  return tx
    .select({
      branchId: balance.branchId,
      value: positive(balance.value, balance.quantity),
      units: positive(balance.quantity, balance.quantity),
    })
    .from(balance)
    .groupBy(balance.branchId)
    .orderBy(desc(positive(balance.value, balance.quantity)))
    .limit(8);
};

export const topProducts = (tx: Tx, branchId?: string) => {
  const balance = balances(tx, branchId);

  return tx
    .select({
      productId: balance.productId,
      quantity: positive(balance.quantity, balance.quantity),
      value: positive(balance.value, balance.quantity),
    })
    .from(balance)
    .groupBy(balance.productId)
    .having(gt(positive(balance.quantity, balance.quantity), 0))
    .orderBy(desc(positive(balance.value, balance.quantity)))
    .limit(TOP);
};

const lots = (tx: Tx, branchId?: string) =>
  tx
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      lotNumber: sql<string>`${stockMoves.lotNumber}`.as('lot_number'),
      expiresAt: sql<Date>`${stockMoves.expiresAt}`.mapWith(stockMoves.expiresAt).as('expires_at'),
      quantity: quantitySum.as('quantity'),
    })
    .from(stockMoves)
    .where(
      and(
        inBranch(stockMoves.branchId, branchId),
        isNotNull(stockMoves.lotNumber),
        isNotNull(stockMoves.expiresAt),
        lt(stockMoves.expiresAt, sql`now() + make_interval(days => ${EXPIRING_DAYS})`),
      ),
    )
    .groupBy(stockMoves.productId, stockMoves.branchId, stockMoves.lotNumber, stockMoves.expiresAt)
    .having(gt(quantitySum, 0));

export const expiringLots = async (tx: Tx, branchId?: string) => {
  const lot = lots(tx, branchId).as('lot');

  const [counts] = await tx
    .select({
      expired: sql`count(*) filter (where ${lot.expiresAt} < now())`.mapWith(Number),
      soon: sql`count(*) filter (where ${lot.expiresAt} >= now())`.mapWith(Number),
    })
    .from(lot);

  const first = await tx.select().from(lot).orderBy(asc(lot.expiresAt)).limit(TOP);

  return { ...(counts ?? { expired: 0, soon: 0 }), lots: first };
};

export const movesByDay = async (tx: Tx, zone: string, branchId?: string) => {
  const rows = await tx
    .select({
      day: localDay(stockMoves.movedAt, zone),
      in: sql`coalesce(sum(${stockMoves.quantity}) filter (where ${stockMoves.quantity} > 0), 0)`.mapWith(
        Number,
      ),
      out: sql`coalesce(-sum(${stockMoves.quantity}) filter (where ${stockMoves.quantity} < 0), 0)`.mapWith(
        Number,
      ),
    })
    .from(stockMoves)
    .where(
      and(
        inBranch(stockMoves.branchId, branchId),
        withinDays(stockMoves.movedAt, zone, CHART_DAYS),
      ),
    )
    .groupBy(sql`1`);

  const byDay = new Map(rows.map((row) => [row.day, row]));

  return lastDays(zone, CHART_DAYS).map((day) => byDay.get(day) ?? { day, in: 0, out: 0 });
};

export const dueRules = async (tx: Tx, branchId?: string) => {
  const due = and(inBranch(stockLevels.branchId, branchId), gt(levelColumns.toOrder, 0));

  const rules = await tx
    .select({
      id: stockLevels.id,
      productId: stockLevels.productId,
      branchId: stockLevels.branchId,
      available: levelColumns.available,
      minQuantity: stockLevels.minQuantity,
      toOrder: levelColumns.toOrder,
    })
    .from(stockLevels)
    .where(due)
    .orderBy(desc(levelColumns.toOrder))
    .limit(TOP);

  const [all] = await tx
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(stockLevels)
    .where(due);

  return { count: all?.count ?? 0, rules };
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
    .where(and(inBranch(stockDocuments.branchId, branchId), eq(stockDocuments.status, 'posted')))
    .orderBy(desc(stockDocuments.postedAt))
    .limit(TOP);
