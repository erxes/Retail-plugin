import { ORPCError } from '@orpc/server';
import { PosRemainders, type ClientConfig } from '@retail/api/pos-client';
import { and, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { callRetail } from '#/configs/cloud.ts';
import { storedPos } from '#/configs/stored.ts';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders, poses, remainders } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { categoryChain, productsById } from '#/orders/catalog.ts';
import type { Till } from '#/orders/save.ts';

/** Retail answers at most this many products at a time. */
const BATCH = 500;

/**
 * What the POS's open orders hold, by product: saved and not paid yet, so another sale can't take
 * it; the order being changed (`exceptOrderId`) holds nothing against itself.
 */
const heldByOpenOrders = async (posId: string, exceptOrderId?: string) =>
  new Map(
    (
      await db
        .select({
          productId: orderItems.productId,
          quantity: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
        })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .where(
          and(
            eq(orders.posId, posId),
            isNull(orders.paidAt),
            ne(orders.status, 'return'),
            exceptOrderId ? ne(orders.id, exceptOrderId) : undefined,
          ),
        )
        .groupBy(orderItems.productId)
    ).map((row) => [row.productId, row.quantity]),
  );

/**
 * The POS's free stock, by product id: what the hub keeps less what its open orders hold, the
 * order being changed (`exceptOrderId`) left out.
 */
export const stockOf = async (posId: string, exceptOrderId?: string) => {
  const held = await heldByOpenOrders(posId, exceptOrderId);
  const kept = await db.select().from(remainders).where(eq(remainders.posId, posId));

  return new Map(
    kept.map((row) => [
      row.productId,
      { ...row, remainder: row.remainder - (held.get(row.productId) ?? 0) },
    ]),
  );
};

/**
 * What the POS sold that retail doesn't have yet, by product: paid orders still waiting to be
 * pushed, which retail's stock doesn't count.
 */
const unpushedSales = async (posId: string) =>
  new Map(
    (
      await db
        .select({
          productId: orderItems.productId,
          quantity: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
        })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .where(
          and(
            eq(orders.posId, posId),
            isNotNull(orders.paidAt),
            ne(orders.syncState, 'synced'),
            ne(orders.status, 'return'),
          ),
        )
        .groupBy(orderItems.productId)
    ).map((row) => [row.productId, row.quantity]),
  );

/**
 * Fetches every product's free stock where the till sells it again, replacing what the hub kept,
 * less what it sold that retail doesn't have yet.
 */
export const refetchRemainders = async (till: Pick<Till, 'posId' | 'token' | 'config'>) => {
  const ids = till.config.products.map(({ id }) => id);

  const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, index) =>
    ids.slice(index * BATCH, (index + 1) * BATCH),
  );

  const fetched = (
    await Promise.all(
      batches.map((productIds) =>
        callRetail(till.token, '/remainders', PosRemainders, { productIds }),
      ),
    )
  ).flatMap((answer) => answer.remainders);

  const now = new Date();
  const unpushed = await unpushedSales(till.posId);

  await db.transaction(async (tx) => {
    await tx.delete(remainders).where(eq(remainders.posId, till.posId));

    if (fetched.length) {
      await tx.insert(remainders).values(
        fetched.map((row) => ({
          posId: till.posId,
          productId: row.productId,
          remainder: row.remainder - (unpushed.get(row.productId) ?? 0),
          fetchedAt: now,
        })),
      );
    }
  });

  return { count: fetched.length, fetchedAt: now };
};

/**
 * Fetches the stock again for each POS that shows or checks it, the one asked or every one: retail
 * keeps the stock, and the till's sales and other places' moves change it.
 */
export const refreshStock = async (posId?: string) => {
  const all = await db
    .select({ id: poses.id })
    .from(poses)
    .where(posId ? eq(poses.id, posId) : undefined);

  await Promise.all(
    all.map(async ({ id }) => {
      const { token, config } = await storedPos(id);

      if (config.pos.showRemainder || config.pos.checkRemainder)
        await refetchRemainders({ posId: id, token, config });
    }),
  );
};

/** `refreshStock` for one POS, its failure only logged: offline, the till sells on what it has. */
export const refreshStockQuietly = (posId: string) =>
  refreshStock(posId).catch((error: unknown) => {
    logger.warn({ err: error, posId }, 'the stock waits for the next round');
  });

/** Moves the kept stock by each line's quantity, `sign` -1 to take it off, until it is fetched again. */
const moveKept = async (
  tx: Tx,
  posId: string,
  lines: { productId: string; quantity: number }[],
  sign: 1 | -1,
) => {
  await Promise.all(
    lines.map((line) =>
      tx
        .update(remainders)
        .set({ remainder: sql`${remainders.remainder} + ${sign * line.quantity}` })
        .where(and(eq(remainders.posId, posId), eq(remainders.productId, line.productId))),
    ),
  );
};

/** Takes a paid order's sold lines off the kept stock. */
export const takeSold = (tx: Tx, posId: string, lines: { productId: string; quantity: number }[]) =>
  moveKept(tx, posId, lines, -1);

/** Puts a returned order's lines back on the kept stock. */
export const putBack = (tx: Tx, posId: string, lines: { productId: string; quantity: number }[]) =>
  moveKept(tx, posId, lines, 1);

/**
 * Refuses a line that would sell more than the kept stock, when the POS checks it and the
 * product's category isn't excluded. A product the hub has no stock for yet isn't checked.
 */
export const checkStock = (
  config: ClientConfig,
  stock: Map<string, { remainder: number }>,
  items: { productId: string; quantity: number }[],
) => {
  if (!config.pos.checkRemainder) return;

  const excluded = new Set(config.pos.checkExcludeCategoryIds);
  const products = productsById(config);
  const wanted = new Map<string, number>();

  for (const item of items) {
    wanted.set(item.productId, (wanted.get(item.productId) ?? 0) + item.quantity);
  }

  const short = [...wanted].flatMap(([productId, quantity]) => {
    const product = products.get(productId);
    const kept = stock.get(productId);

    if (!product || !kept || kept.remainder >= quantity) return [];

    if (categoryChain(config, product.categoryId).some((id) => excluded.has(id))) return [];

    return [`${product.name}: үлдэгдэл ${kept.remainder}`];
  });

  if (short.length) {
    throw new ORPCError('BAD_REQUEST', {
      message: `Үлдэгдэл хүрэхгүй байна (${short.join(', ')})`,
    });
  }
};
