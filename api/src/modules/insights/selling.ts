import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { creditMoves, orders, returnLines, returns } from '#/db/schema.ts';
import { standingExprs } from '#/modules/credit/ledger.ts';
import { inBranch } from '#/modules/dashboard/stock.ts';
import { toMinor } from '#/money.ts';
import { type Insight, insightOf } from './schemas.ts';

const RETURN_DAYS = 30;

const OVERDUE_STEP = toMinor(100_000);

const returnReason = async (tx: Tx, branchId?: string): Promise<Insight[]> => {
  const rows = await tx
    .select({
      reason: returnLines.reason,
      productId: returnLines.productId,
      lines: sql`count(*)`.mapWith(Number),
      amount: sql`sum(${returnLines.amount})`.mapWith(Number),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(
      and(
        ne(returns.status, 'rejected'),
        inBranch(orders.branchId, branchId),
        sql`${returns.createdAt} >= now() - make_interval(days => ${RETURN_DAYS})`,
      ),
    )
    .groupBy(returnLines.reason, returnLines.productId);

  const total = rows.reduce((sum, row) => sum + row.lines, 0);

  const [top] = [...Map.groupBy(rows, (row) => row.reason)]
    .map(([reason, products]) => ({
      reason,
      lines: products.reduce((sum, row) => sum + row.lines, 0),
      amount: products.reduce((sum, row) => sum + row.amount, 0),
      productId: products.toSorted((a, b) => b.lines - a.lines)[0]?.productId ?? null,
    }))
    .toSorted((a, b) => b.lines - a.lines);

  if (!top || total < 3 || top.lines / total < 0.4) return [];

  return [
    insightOf({
      subject: `${branchId ?? 'all'}/${top.reason}`,
      level: Math.round((top.lines / total) * 10),
      kind: 'return_reason',
      severity: 'warning',
      value: Math.round((top.lines / total) * 100),
      count: total,
      amount: top.amount,
      reason: top.reason,
      productId: top.productId,
      branchId: branchId ?? null,
    }),
  ];
};

export const sellingInsights = (tx: Tx, branchId?: string) => returnReason(tx, branchId);

export const creditInsights = async (tx: Tx): Promise<Insight[]> => {
  const { balance, overdue } = standingExprs(new Date());

  const rows = await tx
    .select({ companyId: creditMoves.companyId, balance, overdue })
    .from(creditMoves)
    .groupBy(creditMoves.companyId)
    .having(gt(overdue, 0))
    .orderBy(desc(overdue))
    .limit(3);

  return rows.map((row) => {
    const share = row.balance > 0 ? Math.round((row.overdue / row.balance) * 100) : 100;

    return insightOf({
      subject: row.companyId,
      level: Math.floor(row.overdue / OVERDUE_STEP),
      kind: 'overdue_credit',
      severity: share >= 50 ? 'critical' : 'warning',
      value: share,
      amount: row.overdue,
      companyId: row.companyId,
    });
  });
};
