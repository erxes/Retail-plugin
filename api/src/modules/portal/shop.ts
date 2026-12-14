import { ORPCError } from '@orpc/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { productCategories, products } from '#/db/schema.ts';
import { catalogWhere, stockOf, withPrices } from '#/modules/catalog/catalog.ts';
import { customer, shopErrors, sourceOf, StoreId, storeOf } from './base.ts';

/** Under 20 boxes, or 20 pieces of a product with no pack, is low: the rep app's «Цөөн» too. */
const LOW = 20;

const AVAILABILITY = ['in_stock', 'low', 'out'] as const;

const Product = createSelectSchema(products);

const CatalogRow = Product.pick({
  code: true,
  name: true,
  unit: true,
  packSize: true,
  categoryId: true,
  alcohol: true,
}).extend({
  productId: z.string(),
  unitPrice: z.number().nullable(),
  availability: z.enum(AVAILABILITY),
  restockAt: z.date().nullable(),
  allowed: z.boolean(),
});

const ProductDetail = CatalogRow.extend({ description: z.string() });

const Category = createSelectSchema(productCategories).pick({
  id: true,
  code: true,
  name: true,
  parentId: true,
});

/** The products a store may order from its warehouse, as the shop sees them. */
const catalogRows = (tx: Tx, branchId: string, licensed: boolean) => {
  const { free, restockAt } = stockOf(branchId);

  return tx
    .select({
      productId: products.id,
      code: products.code,
      name: products.name,
      unit: products.unit,
      packSize: products.packSize,
      categoryId: products.categoryId,
      alcohol: products.alcohol,
      description: products.description,
      availability: sql<(typeof AVAILABILITY)[number]>`case
        when ${free} <= 0 then 'out'
        when ${free} < ${LOW} * coalesce(${products.packSize}, 1) then 'low'
        else 'in_stock' end`,
      restockAt,
      allowed: sql<boolean>`(not ${products.alcohol} or ${licensed})`,
    })
    .from(products);
};

const categories = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/categories',
    summary: 'List the product categories a store orders from, by name',
  })
  .input(StoreId)
  .output(z.object({ items: z.array(Category) }))
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      await storeOf(tx, shopper, input.storeId);

      return {
        items: await tx
          .select({
            id: productCategories.id,
            code: productCategories.code,
            name: productCategories.name,
            parentId: productCategories.parentId,
          })
          .from(productCategories)
          .orderBy(asc(productCategories.name)),
      };
    }),
  );

const catalog = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/catalog',
    summary:
      'What a store may order: each product’s price, whether it is in stock, low or out and when more comes, and whether the store may buy it (alcohol needs a licence)',
  })
  .errors(shopErrors)
  .input(
    StoreId.extend({
      categoryId: z.string().optional(),
      search: z.string().trim().max(200).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(CatalogRow), nextCursor: z.number().nullable() }))
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);
      const branchId = await sourceOf(tx, store);

      const rows = await catalogRows(tx, branchId, store.alcoholLicensed)
        .where(catalogWhere(input))
        .orderBy(asc(products.name), asc(products.id))
        .limit(input.limit + 1)
        .offset(input.cursor);

      return {
        items: await withPrices(tx, branchId, rows.slice(0, input.limit)),
        nextCursor: rows.length > input.limit ? input.cursor + input.limit : null,
      };
    }),
  );

const product = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/products/{productId}',
    summary: 'Get one product a store may order, with its description',
  })
  .errors(shopErrors)
  .input(StoreId.extend({ productId: z.string().trim().min(1).max(100) }))
  .output(ProductDetail)
  .handler(({ input, context: { inOrg, ...shopper } }) =>
    inOrg(async (tx) => {
      const store = await storeOf(tx, shopper, input.storeId);
      const branchId = await sourceOf(tx, store);

      const [row] = await catalogRows(tx, branchId, store.alcoholLicensed).where(
        and(catalogWhere({}), eq(products.id, input.productId)),
      );

      if (!row) throw new ORPCError('NOT_FOUND', { message: 'No such product' });

      const [priced] = await withPrices(tx, branchId, [row]);

      return priced ?? { ...row, unitPrice: null };
    }),
  );

export const shopRoutes = { categories, catalog, product };
