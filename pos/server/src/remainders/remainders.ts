import { ORPCError } from '@orpc/server';
import { PosRemainders } from '@retail/api/pos-client';
import { and, count, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { callRetail, type PosLink } from '#/configs/cloud.ts';
import { storedPos } from '#/configs/stored.ts';
import { db, type Tx } from '#/db/client.ts';
import { orderItems, orders, poses, remainders } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { categoryChain, productsById } from '#/orders/catalog.ts';
import type { Till } from '#/orders/save.ts';

/** The stock as the hub knows it: a product not among `byProduct` has none. */
interface KnownStock {
  /** When it was fetched; null while the hub has never had it. */
  fetchedAt: Date | null;
  byProduct: Map<string, number>;
}

/** A quantity to a thousandth, a gram of a kilo: 0.3 less 0.2 is 0.1 again, not a little less. */
const toThousandth = (quantity: number) => Math.round(quantity * 1000) / 1000;

/** What of the stock is asked for: with no `productIds`, all a store has, which is thousands. */
interface StockQuery {
  /** The order being changed: it holds nothing against itself. */
  exceptOrderId?: string;
  productIds?: string[];
}

/**
 * What the POS's open orders hold, by product: saved and not paid yet, so another sale can't take
 * it.
 */
const heldByOpenOrders = async (tx: Tx, posId: string, { exceptOrderId, productIds }: StockQuery) =>
  new Map(
    (
      await tx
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
            productIds ? inArray(orderItems.productId, productIds) : undefined,
          ),
        )
        .groupBy(orderItems.productId)
    ).map((row) => [row.productId, row.quantity]),
  );

/** The POS's free stock: what the hub keeps less what its open orders hold. */
export const stockOf = async (
  tx: Tx,
  posId: string,
  query: StockQuery = {},
): Promise<KnownStock> => {
  const [pos] = await tx.select({ stockAt: poses.stockAt }).from(poses).where(eq(poses.id, posId));
  const held = await heldByOpenOrders(tx, posId, query);

  const kept = await tx
    .select({ productId: remainders.productId, remainder: remainders.remainder })
    .from(remainders)
    .where(
      and(
        eq(remainders.posId, posId),
        query.productIds ? inArray(remainders.productId, query.productIds) : undefined,
      ),
    );

  const byProduct = new Map(kept.map((row) => [row.productId, toThousandth(row.remainder)]));

  for (const [productId, quantity] of held)
    byProduct.set(productId, toThousandth((byProduct.get(productId) ?? 0) - quantity));

  return { fetchedAt: pos?.stockAt ?? null, byProduct };
};

/**
 * What the POS sold that the stock asked for at `askedAt` may not count, by product: paid orders
 * still waiting to be pushed, and those retail got since.
 */
const uncountedSales = async (tx: Tx, posId: string, askedAt: Date) =>
  new Map(
    (
      await tx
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
            or(ne(orders.syncState, 'synced'), gt(orders.syncedAt, askedAt)),
            ne(orders.status, 'return'),
          ),
        )
        .groupBy(orderItems.productId)
    ).map((row) => [row.productId, row.quantity]),
  );

/**
 * Fetches the store's free stock again, replacing what the hub kept, less what it sold that retail
 * may not have counted: a sale pushed while a store's stock is read is taken off twice rather than
 * not at all, until the next fetch. SQLite itself compares the two and writes only what changed: a
 * store has thousands of products, and this is done every minute.
 */
export const refetchRemainders = async (pos: PosLink) => {
  const askedAt = new Date();
  const fetched = await callRetail(pos, '/remainders', PosRemainders);

  // In one transaction, so a sale paid meanwhile is taken off either here or after.
  return db.transaction(async (tx) => {
    const byProduct = new Map(fetched.remainders.map((row) => [row.productId, row.remainder]));

    for (const [productId, quantity] of await uncountedSales(tx, pos.posId, askedAt))
      byProduct.set(productId, toThousandth((byProduct.get(productId) ?? 0) - quantity));

    const now = JSON.stringify([...byProduct]);
    const stockAt = new Date();

    await tx.run(sql`
      insert into remainders (pos_id, product_id, remainder)
      select ${pos.posId}, value ->> 0, value ->> 1 from json_each(${now}) where true
      on conflict (pos_id, product_id) do update set remainder = excluded.remainder
      where remainder <> excluded.remainder`);

    const [kept] = await tx
      .select({ products: count() })
      .from(remainders)
      .where(eq(remainders.posId, pos.posId));

    // More than were fetched: some are gone. Only then is the long list sent to SQLite again.
    if (kept && kept.products > byProduct.size) {
      await tx.run(sql`
        delete from remainders where pos_id = ${pos.posId}
        and product_id not in (select value ->> 0 from json_each(${now}))`);
    }

    await tx.update(poses).set({ stockAt }).where(eq(poses.id, pos.posId));

    return { count: byProduct.size, fetchedAt: stockAt };
  });
};

/**
 * Fetches the POS's stock again when its till shows or checks it: retail keeps the stock, and the
 * till's sales and other places' moves change it.
 */
export const refreshStock = async (pos: PosLink) => {
  const { config } = await storedPos(pos.posId);

  if (config.pos.showRemainder || config.pos.checkRemainder) await refetchRemainders(pos);
};

/** `refreshStock`, its failure only logged: offline, the till sells on what it has. */
export const refreshStockQuietly = (pos: PosLink) =>
  refreshStock(pos).catch((error: unknown) => {
    logger.warn({ err: error, posId: pos.posId }, 'the stock waits for the next round');
  });

interface SoldLine {
  productId: string;
  quantity: number;
}

/** Each product's quantity in the lines: a product can be on more than one. */
const byProductOf = (lines: SoldLine[]) => {
  const total = new Map<string, number>();

  for (const line of lines) {
    total.set(line.productId, toThousandth((total.get(line.productId) ?? 0) + line.quantity));
  }

  return total;
};

/** Moves the kept stock by what the lines add up to, `sign` -1 to take it off, until the next fetch. */
const moveKept = async (tx: Tx, posId: string, lines: SoldLine[], sign: 1 | -1) => {
  const rows = [...byProductOf(lines)].map(([productId, quantity]) => ({
    posId,
    productId,
    remainder: sign * quantity,
  }));

  if (!rows.length) return;

  await tx
    .insert(remainders)
    .values(rows)
    .onConflictDoUpdate({
      target: [remainders.posId, remainders.productId],
      set: { remainder: sql`${remainders.remainder} + excluded.remainder` },
    });
};

/** Takes a paid order's sold lines off the kept stock. */
export const takeSold = (tx: Tx, posId: string, lines: SoldLine[]) =>
  moveKept(tx, posId, lines, -1);

/** Puts a returned order's lines back on the kept stock. */
export const putBack = (tx: Tx, posId: string, lines: SoldLine[]) => moveKept(tx, posId, lines, 1);

/**
 * Refuses lines that would sell more than the kept stock, when the POS checks it and the product's
 * category isn't excluded; the order they are of (`orderId`) holds nothing against itself. Before
 * the hub's first fetch nothing is checked.
 */
export const checkStock = async (
  tx: Tx,
  { posId, config }: Pick<Till, 'posId' | 'config'>,
  items: SoldLine[],
  orderId?: string,
) => {
  if (!config.pos.checkRemainder) return;

  const wanted = byProductOf(items);

  const { fetchedAt, byProduct } = await stockOf(tx, posId, {
    exceptOrderId: orderId,
    productIds: [...wanted.keys()],
  });

  if (!fetchedAt) return;

  const excluded = new Set(config.pos.checkExcludeCategoryIds);
  const products = productsById(config);

  const short = [...wanted].flatMap(([productId, quantity]) => {
    const product = products.get(productId);
    const left = byProduct.get(productId) ?? 0;

    if (!product || left >= quantity) return [];

    if (categoryChain(config, product.categoryId).some((id) => excluded.has(id))) return [];

    return [`${product.name}: үлдэгдэл ${left}`];
  });

  if (short.length) {
    throw new ORPCError('BAD_REQUEST', {
      message: `Үлдэгдэл хүрэхгүй байна (${short.join(', ')})`,
    });
  }
};
