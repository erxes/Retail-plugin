import { ORPCError } from '@orpc/server';
import { PosRemainders, type ClientConfig } from '@retail/api/pos-client';
import { and, eq, sql } from 'drizzle-orm';
import { callRetail } from '#/configs/cloud.ts';
import { db, type Tx } from '#/db/client.ts';
import { remainders } from '#/db/schema.ts';
import { categoryChain, productsById } from '#/orders/catalog.ts';
import type { Till } from '#/orders/save.ts';

/** Retail answers at most this many products at a time. */
const BATCH = 500;

/** The POS's stock as the hub keeps it, by product id. */
export const stockOf = async (posId: string) =>
  new Map(
    (await db.select().from(remainders).where(eq(remainders.posId, posId))).map((row) => [
      row.productId,
      row,
    ]),
  );

/** Fetches every product's free stock at the store again, replacing what the hub kept. */
export const refetchRemainders = async (till: Till) => {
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

  await db.transaction(async (tx) => {
    await tx.delete(remainders).where(eq(remainders.posId, till.posId));

    if (fetched.length) {
      await tx.insert(remainders).values(
        fetched.map((row) => ({
          posId: till.posId,
          productId: row.productId,
          remainder: row.remainder,
          fetchedAt: now,
        })),
      );
    }
  });

  return { count: fetched.length, fetchedAt: now };
};

/** Takes a paid order's sold lines off the kept stock, until it is fetched again. */
export const takeSold = async (
  tx: Tx,
  posId: string,
  lines: { productId: string; quantity: number }[],
) => {
  await Promise.all(
    lines.map((line) =>
      tx
        .update(remainders)
        .set({ remainder: sql`${remainders.remainder} - ${line.quantity}` })
        .where(and(eq(remainders.posId, posId), eq(remainders.productId, line.productId))),
    ),
  );
};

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
