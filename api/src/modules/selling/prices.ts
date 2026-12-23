import { and, eq, gt, inArray, isNull, lte, min, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { priceListItems, priceLists } from '#/db/schema.ts';
import type { CoreProduct } from '#/modules/products/core.ts';
import { activeProducts } from '#/modules/products/products.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

export interface Asked {
  productId: string;
  quantity: number;
}

const listsAt = (branchId: string, at: Date) =>
  and(
    eq(priceLists.status, 'active'),
    or(isNull(priceLists.branchId), eq(priceLists.branchId, branchId)),
    or(isNull(priceLists.startsAt), lte(priceLists.startsAt, at)),
    or(isNull(priceLists.endsAt), gt(priceLists.endsAt, at)),
  );

/**
 * Each line's unit price in a branch at a moment: the lowest of the product's shelf price and what
 * active price lists give it there from the quantity ordered up; null for none.
 */
export const pricesOf = async (
  tx: Tx,
  shelfOf: Map<string, Pick<CoreProduct, 'name' | 'price'>>,
  branchId: string,
  lines: Asked[],
  at = new Date(),
) => {
  const ids = [...new Set(lines.map((line) => line.productId))];

  if (ids.length === 0) return [];

  const listed = await tx
    .select({
      productId: priceListItems.productId,
      minQuantity: priceListItems.minQuantity,
      price: min(priceListItems.price).mapWith(Number),
    })
    .from(priceListItems)
    .innerJoin(priceLists, eq(priceLists.id, priceListItems.priceListId))
    .where(and(inArray(priceListItems.productId, ids), listsAt(branchId, at)))
    .groupBy(priceListItems.productId, priceListItems.minQuantity);

  const totalOf = new Map(
    [...Map.groupBy(lines, (line) => line.productId)].map(([productId, same]) => [
      productId,
      same.reduce((sum, line) => sum + line.quantity, 0),
    ]),
  );

  return lines.map(({ productId, quantity }) => {
    const product = shelfOf.get(productId);
    const ordered = totalOf.get(productId) ?? quantity;

    const prices = [
      ...(product && product.price > 0 ? [product.price] : []),
      ...listed
        .filter((item) => item.productId === productId && item.minQuantity <= ordered)
        .map((item) => item.price),
    ];

    return {
      productId,
      name: product?.name ?? productId,
      quantity,
      unitPrice: prices.length ? Math.min(...prices) : null,
    };
  });
};

const quote = reads(PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary: 'Price lines in a branch now, from price lists and shelf prices',
  })
  .input(
    z.object({
      branchId: z.string().trim().min(1),
      lines: z
        .array(
          z.object({ productId: z.string().trim().min(1), quantity: z.coerce.number().positive() }),
        )
        .max(500),
    }),
  )
  .output(
    z.object({
      data: z.array(
        z.object({
          productId: z.string(),
          quantity: z.number(),
          unitPrice: z.number().nullable(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const products = await activeProducts(
      member.orgId,
      input.lines.map((line) => line.productId),
    );

    return { data: await pricesOf(tx, products, input.branchId, input.lines) };
  });

export const quoteProcedures = { quote };
