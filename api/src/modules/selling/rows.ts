import { ORPCError } from '@orpc/server';
import { asc, eq, getTableColumns, type SQLWrapper, sql, type Table } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  coupons,
  orderLines,
  orders,
  pickLines,
  pickLists,
  productPlaces,
} from '#/db/schema.ts';

// An order as retail reads it: its row, its company's name, its lines and the gate each leaves.

const { orgId: _orgId, confirmedAt: _retired, ...columns } = getTableColumns(orders);

const { orgId: _lineOrg, orderId: _orderId, ...lineColumns } = getTableColumns(orderLines);

export const orderRows = (tx: Tx) =>
  tx
    .select({ ...columns, companyName: companies.primaryName })
    .from(orders)
    .leftJoin(companies, eq(companies.id, orders.companyId));

/** A column named with its table: a select from one table leaves its columns bare. */
const qualified = (table: Table, column: string) => sql`${table}.${sql.identifier(column)}`;

/** Where a line's goods leave from: its pick list's gate, else its product's, else the place. */
export const lineGate = (branchId: string | SQLWrapper) =>
  sql<string>`coalesce(
    (select ${qualified(pickLists, 'gate_branch_id')} from ${pickLines} join ${pickLists} on ${qualified(pickLists, 'id')} = ${qualified(pickLines, 'pick_list_id')} where ${qualified(pickLines, 'order_line_id')} = ${qualified(orderLines, 'id')} limit 1),
    (select ${qualified(productPlaces, 'gate_branch_id')} from ${productPlaces} where ${qualified(productPlaces, 'warehouse_branch_id')} = ${branchId} and ${qualified(productPlaces, 'product_id')} = ${qualified(orderLines, 'product_id')}),
    ${branchId})`;

const linesOf = (tx: Tx, order: { id: string; branchId: string }) =>
  tx
    .select({
      ...lineColumns,
      gateBranchId: lineGate(order.branchId),
    })
    .from(orderLines)
    .where(eq(orderLines.orderId, order.id))
    .orderBy(asc(orderLines.position));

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
    .select({ status: orders.status, kind: orders.kind, createdBy: orders.createdBy })
    .from(orders)
    .where(eq(orders.id, id))
    .for('update');

  if (!order) throw notFound();

  return order;
};
