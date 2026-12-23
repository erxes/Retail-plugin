import { and, eq, gte, inArray, isNotNull, lt, sql, type SQLWrapper } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import {
  orderLines,
  orders,
  returnLines,
  returns,
  stockDocuments,
  stockLines,
} from '#/db/schema.ts';
import { localDay } from '#/days.ts';
import { inScope, type Scope } from '#/modules/places/scope.ts';

// What retail's own records moved in a period: its sales, transfers and stock documents, as it
// sends them to core. Core keeps the balances; a report sums retail's flows over a period.

/** Where a flow came from: a till, a delivered order, a transfer, or a stock document's kind. */
export type FlowSource =
  | 'pos'
  | 'orders'
  | 'transfer'
  | 'receipt'
  | 'issue'
  | 'adjustment'
  | 'count'
  | 'correction';

export interface Period {
  from: Date;
  to: Date;
}

export interface Flow {
  productId: string;
  source: FlowSource;
  day: string;
  /** In above 0, out below. */
  quantity: number;
}

const within = (at: SQLWrapper, { from, to }: Period) => and(gte(at, from), lt(at, to));

const quantitySum = (expr: SQLWrapper) => sql`coalesce(sum(${expr}), 0)`.mapWith(Number);

/** What sales took out (less what their returns brought back) and transfers moved. */
const orderFlows = async (tx: Tx, period: Period, zone: string, scope: Scope) => {
  const source = sql<FlowSource>`case ${orders.kind} when 'pos' then 'pos' when 'transfer' then 'transfer' else 'orders' end`;

  const out = await tx
    .select({
      productId: orderLines.productId,
      source,
      day: localDay(orders.shippedAt, zone),
      quantity: quantitySum(sql`-${orderLines.quantity}`),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        isNotNull(orders.shippedAt),
        inArray(orders.status, ['shipped', 'delivered', 'returned']),
        within(orders.shippedAt, period),
        inScope(scope, orders.branchId),
      ),
    )
    .groupBy(orderLines.productId, sql`2`, sql`3`);

  const arrived = await tx
    .select({
      productId: orderLines.productId,
      source: sql<FlowSource>`'transfer'`,
      day: localDay(orders.deliveredAt, zone),
      quantity: quantitySum(sql`coalesce(${orderLines.receivedQuantity}, ${orderLines.quantity})`),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        eq(orders.kind, 'transfer'),
        eq(orders.status, 'delivered'),
        within(orders.deliveredAt, period),
        inScope(scope, orders.toBranchId),
      ),
    )
    .groupBy(orderLines.productId, sql`3`);

  const returned = await tx
    .select({
      productId: orderLines.productId,
      source,
      day: localDay(orders.closedAt, zone),
      quantity: quantitySum(orderLines.quantity),
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        eq(orders.status, 'returned'),
        isNotNull(orders.shippedAt),
        within(orders.closedAt, period),
        inScope(scope, orders.branchId),
      ),
    )
    .groupBy(orderLines.productId, sql`2`, sql`3`);

  const back = await tx
    .select({
      productId: returnLines.productId,
      source,
      day: localDay(returns.checkedAt, zone),
      quantity: quantitySum(returnLines.restocked),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(
      and(
        eq(returns.status, 'received'),
        isNotNull(returns.checkedAt),
        within(returns.checkedAt, period),
        inScope(scope, orders.branchId),
      ),
    )
    .groupBy(returnLines.productId, sql`2`, sql`3`);

  return [...out, ...arrived, ...returned, ...back];
};

/** What posted stock documents moved: a count by what it found less what was there. */
const documentFlows = async (tx: Tx, period: Period, zone: string, scope: Scope) => {
  const change = sql`case ${stockDocuments.kind}
    when 'receipt' then ${stockLines.quantity}
    when 'adjustment' then ${stockLines.quantity}
    when 'correction' then ${stockLines.quantity}
    when 'count' then ${stockLines.quantity} - coalesce(${stockLines.systemQuantity}, ${stockLines.quantity})
    else -${stockLines.quantity} end`;

  const posted = and(
    eq(stockDocuments.status, 'posted'),
    within(stockDocuments.documentDate, period),
  );

  const moved = await tx
    .select({
      productId: stockLines.productId,
      source: sql<FlowSource>`${stockDocuments.kind}`,
      day: localDay(stockDocuments.documentDate, zone),
      quantity: quantitySum(change),
    })
    .from(stockLines)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockLines.documentId))
    .where(and(posted, inScope(scope, stockDocuments.branchId)))
    .groupBy(stockLines.productId, sql`2`, sql`3`);

  const transferredIn = await tx
    .select({
      productId: stockLines.productId,
      source: sql<FlowSource>`'transfer'`,
      day: localDay(stockDocuments.documentDate, zone),
      quantity: quantitySum(stockLines.quantity),
    })
    .from(stockLines)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockLines.documentId))
    .where(
      and(posted, eq(stockDocuments.kind, 'transfer'), inScope(scope, stockDocuments.toBranchId)),
    )
    .groupBy(stockLines.productId, sql`3`);

  return [...moved, ...transferredIn];
};

/** Every flow of a period over the scope's places, by product and day. */
export const flowsOf = async (
  tx: Tx,
  period: Period,
  zone: string,
  scope: Scope,
): Promise<Flow[]> => [
  ...(await orderFlows(tx, period, zone, scope)),
  ...(await documentFlows(tx, period, zone, scope)),
];
