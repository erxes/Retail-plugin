import { ORPCError } from '@orpc/server';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';
import type { OrderFilter } from './shapes.ts';

export type Order = typeof orders.$inferSelect;

/** The order with its lines, or null when the POS has no such order. */
export const findOrder = async (tx: Tx, posId: string, id: string) => {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.posId, posId), eq(orders.id, id)));

  if (!order) return null;

  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, id))
    .orderBy(asc(orderItems.position));

  return { ...order, items };
};

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof findOrder>>>;

/** The order with its lines, or NOT_FOUND when the POS has no such order. */
export const orderDetail = async (tx: Tx, posId: string, id: string) => {
  const order = await findOrder(tx, posId, id);

  if (!order) throw new ORPCError('NOT_FOUND', { message: 'Захиалга олдсонгүй' });

  return order;
};

/** What the payments on an order add up to. */
export const paidSum = (order: Pick<Order, 'cashAmount' | 'mobileAmount' | 'paidAmounts'>) =>
  order.cashAmount +
  order.mobileAmount +
  order.paidAmounts.reduce((sum, paid) => sum + paid.amount, 0);

const whereOf = (posId: string, filter: z.infer<typeof OrderFilter>) => {
  const conditions: (SQL | undefined)[] = [eq(orders.posId, posId)];

  if (filter.search) {
    conditions.push(
      or(like(orders.number, `%${filter.search}%`), like(orders.buyerName, `%${filter.search}%`)),
    );
  }

  if (filter.statuses?.length) conditions.push(inArray(orders.status, filter.statuses));

  if (filter.types?.length) conditions.push(inArray(orders.type, filter.types));

  if (filter.paid !== undefined) {
    conditions.push(filter.paid ? isNotNull(orders.paidAt) : isNull(orders.paidAt));
  }

  if (filter.from) conditions.push(gte(orders.createdAt, filter.from));

  if (filter.to) conditions.push(lte(orders.createdAt, filter.to));

  if (filter.userId) conditions.push(eq(orders.userId, filter.userId));

  if (filter.dueFrom) conditions.push(gte(orders.dueAt, filter.dueFrom));

  if (filter.dueTo) conditions.push(lte(orders.dueAt, filter.dueTo));

  return and(...conditions);
};

/** A page of the POS's orders in the order asked (newest first by default), with how many match. */
export const listOrders = async (posId: string, filter: z.infer<typeof OrderFilter>) => {
  const where = whereOf(posId, filter);
  const direction = filter.sortDirection === 'asc' ? asc : desc;

  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(where)
      .orderBy(direction(orders[filter.sortField]), direction(orders.number))
      .limit(filter.perPage)
      .offset((filter.page - 1) * filter.perPage),
    db.select({ value: count() }).from(orders).where(where),
  ]);

  return { orders: rows, total: total?.value ?? 0 };
};

/** A page of orders with their lines, for the kitchen screen, with how many match. */
export const ordersWithItems = async (posId: string, filter: z.infer<typeof OrderFilter>) => {
  const { orders: rows, total } = await listOrders(posId, filter);
  const ids = rows.map((order) => order.id);

  const items = ids.length
    ? await db
        .select()
        .from(orderItems)
        .where(inArray(orderItems.orderId, ids))
        .orderBy(asc(orderItems.position))
    : [];

  return {
    orders: rows.map((order) => ({
      ...order,
      items: items.filter((item) => item.orderId === order.id),
    })),
    total,
  };
};
