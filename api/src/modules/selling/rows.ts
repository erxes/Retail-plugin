import { ORPCError } from '@orpc/server';
import { asc, eq, getTableColumns, type SQLWrapper, sql, type Table } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  coupons,
  gates,
  orderLines,
  orders,
  pickLines,
  pickLists,
  productPlaces,
} from '#/db/schema.ts';

// An order as retail reads it: its row, its company's name, its lines and the gate each is
// picked at.

const { orgId: _orgId, confirmedAt: _retired, ...columns } = getTableColumns(orders);

const { orgId: _lineOrg, orderId: _orderId, ...lineColumns } = getTableColumns(orderLines);

/** The steps of an order's day, as Today counts them and the orders list filters them. */
export const ORDER_STEPS = [
  'draft',
  'accepted',
  'picking',
  'ready',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
] as const;

/**
 * Where an order is in its day: its status, an accepted one told apart as waiting to be picked
 * (`accepted`), being picked (a list of it started: `picking`) or picked in full (`ready`).
 */
export const ORDER_STEP = sql<(typeof ORDER_STEPS)[number]>`case
  when ${orders.status} = 'accepted' and ${orders.readyAt} is not null then 'ready'
  when ${orders.status} = 'accepted' and exists (
    select 1 from ${pickLists}
    where ${pickLists.orderId} = ${orders.id} and ${pickLists.status} <> 'open'
  ) then 'picking'
  else ${orders.status}
end`;

export const orderRows = (tx: Tx) =>
  tx
    .select({ ...columns, companyName: companies.primaryName })
    .from(orders)
    .leftJoin(companies, eq(companies.id, orders.companyId));

/** A column named with its table: a select from one table leaves its columns bare. */
const qualified = (table: Table, column: string) => sql`${table}.${sql.identifier(column)}`;

/**
 * The gate a line is picked at: its pick list's, kept as it was when the order was accepted
 * (null for the general list), else the gate its product is at in the warehouse now, else none.
 */
export const lineGateId = (branchId: string | SQLWrapper) =>
  sql<string | null>`case
    when exists (select 1 from ${pickLines} where ${qualified(pickLines, 'order_line_id')} = ${qualified(orderLines, 'id')})
      then (select ${qualified(pickLists, 'gate_id')} from ${pickLines} join ${pickLists} on ${qualified(pickLists, 'id')} = ${qualified(pickLines, 'pick_list_id')} where ${qualified(pickLines, 'order_line_id')} = ${qualified(orderLines, 'id')} limit 1)
    else (select ${qualified(productPlaces, 'gate_id')} from ${productPlaces} where ${qualified(productPlaces, 'warehouse_branch_id')} = ${branchId} and ${qualified(productPlaces, 'product_id')} = ${qualified(orderLines, 'product_id')})
  end`;

const linesOf = (tx: Tx, order: { id: string; branchId: string }) => {
  const gateId = lineGateId(order.branchId);

  return tx
    .select({
      ...lineColumns,
      gateId,
      gateName: sql<
        string | null
      >`(select ${qualified(gates, 'name')} from ${gates} where ${qualified(gates, 'id')} = ${gateId})`,
    })
    .from(orderLines)
    .where(eq(orderLines.orderId, order.id))
    .orderBy(asc(orderLines.position));
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such order' });

export const orderWithLines = async (tx: Tx, id: string) => {
  const [order] = await orderRows(tx).where(eq(orders.id, id));

  if (!order) throw notFound();

  const lines = await linesOf(tx, order);

  const [coupon] = order.couponId
    ? await tx.select({ code: coupons.code }).from(coupons).where(eq(coupons.id, order.couponId))
    : [];

  return { ...order, couponCode: coupon?.code ?? null, lines };
};

export const lockedOrder = async (tx: Tx, id: string) => {
  const [order] = await tx
    .select({
      status: orders.status,
      kind: orders.kind,
      createdBy: orders.createdBy,
      branchId: orders.branchId,
      toBranchId: orders.toBranchId,
    })
    .from(orders)
    .where(eq(orders.id, id))
    .for('update');

  if (!order) throw notFound();

  return order;
};
