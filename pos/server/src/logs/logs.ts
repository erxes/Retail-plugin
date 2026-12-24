import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, gte, like, lte, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { isAdmin } from '#/auth/roles.ts';
import { db } from '#/db/client.ts';
import { orderLogs } from '#/db/schema.ts';
import { tillProcedure } from '#/orders/orders.ts';
import type { Till } from '#/orders/save.ts';
import { CartLog, LogFilter, LogRow } from './shapes.ts';
import { itemActions, writeLog } from './write.ts';

// The change logs: admins read them; every till writes what its cashier took off a cart.

const assertAdmin = (till: Till) => {
  if (!isAdmin(till.config, till.userId)) {
    throw new ORPCError('FORBIDDEN', { message: 'Хандах эрхгүй' });
  }
};

const whereOf = (posId: string, filter: z.infer<typeof LogFilter>) => {
  const conditions: (SQL | undefined)[] = [
    eq(orderLogs.posId, posId),
    filter.orderNumber ? like(orderLogs.orderNumber, `%${filter.orderNumber}%`) : undefined,
    filter.orderId ? eq(orderLogs.orderId, filter.orderId) : undefined,
    filter.source ? eq(orderLogs.source, filter.source) : undefined,
    filter.userId ? eq(orderLogs.userId, filter.userId) : undefined,
    filter.from ? gte(orderLogs.occurredAt, filter.from) : undefined,
    filter.to ? lte(orderLogs.occurredAt, filter.to) : undefined,
  ];

  return and(...conditions);
};

/** A page of the POS's change logs, newest first, with how many match. Admins only. */
const list = tillProcedure
  .input(LogFilter)
  .output(z.object({ logs: z.array(LogRow), total: z.int().min(0) }))
  .handler(async ({ context: { till }, input }) => {
    assertAdmin(till);

    const where = whereOf(till.posId, input);

    const logs = await db
      .select()
      .from(orderLogs)
      .where(where)
      .orderBy(desc(orderLogs.occurredAt))
      .limit(input.perPage)
      .offset((input.page - 1) * input.perPage);

    const [total] = await db.select({ count: count() }).from(orderLogs).where(where);

    return { logs, total: total?.count ?? 0 };
  });

/** Records lines the cashier took off or lessened in the cart, by the signed-in cashier. */
const cart = tillProcedure
  .input(CartLog)
  .output(CartLog.pick({ id: true }))
  .handler(async ({ context: { till }, input }) => {
    await writeLog(db, {
      id: input.id,
      posId: till.posId,
      source: 'cart',
      action: 'update',
      userId: till.userId,
      orderId: input.orderId ?? null,
      cartId: input.cartId,
      occurredAt: input.occurredAt,
      changes: [
        { field: 'items', oldValue: input.beforeItems, newValue: input.afterItems },
        { field: 'itemActions', newValue: itemActions(input.beforeItems, input.afterItems) },
      ],
    });

    return { id: input.id };
  });

export const logProcedures = { list, cart };
