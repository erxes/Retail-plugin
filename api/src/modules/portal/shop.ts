import { ProductCategory } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { core } from '#/core.ts';
import { catalogProducts, catalogRows, stockedFirst } from '#/modules/catalog/catalog.ts';
import type { CatalogProduct } from '#/modules/products/catalogCopy.ts';
import { lookupProducts } from '#/modules/products/core.ts';
import { customer, shopErrors, sourceOf, StoreId, storeOf } from './base.ts';

/** Under 20 boxes, or 20 pieces of a product with no pack, is low: the rep app's «Цөөн» too. */
const LOW = 20;

const AVAILABILITY = ['in_stock', 'low', 'out'] as const;

const CatalogRow = z.object({
  productId: z.string(),
  code: z.string(),
  name: z.string(),
  unit: z.string(),
  packSize: z.number().nullable(),
  categoryId: z.string().nullable(),
  alcohol: z.boolean(),
  unitPrice: z.number().nullable(),
  availability: z.enum(AVAILABILITY),
  allowed: z.boolean(),
});

const ProductDetail = CatalogRow.extend({ description: z.string() });

const Category = ProductCategory.pick({ id: true, code: true, name: true, parentId: true });

const availabilityOf = (free: number, packSize: number | null): (typeof AVAILABILITY)[number] => {
  if (free <= 0) return 'out';

  return free < LOW * (packSize ?? 1) ? 'low' : 'in_stock';
};

/** The products a store may order from its warehouse, as the shop sees them. */
const shopRows = async (
  tx: Tx,
  { orgId, branchId, licensed }: { orgId: string; branchId: string; licensed: boolean },
  products: CatalogProduct[],
) =>
  (await catalogRows(tx, { orgId, branchId }, products)).map((row) => ({
    productId: row.productId,
    code: row.code,
    name: row.name,
    unit: row.unit,
    packSize: row.packSize,
    categoryId: row.categoryId,
    alcohol: row.alcohol,
    unitPrice: row.unitPrice,
    availability: availabilityOf(row.free, row.packSize),
    allowed: !row.alcohol || licensed,
  }));

const categories = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/categories',
    summary: 'List the product categories a store orders from, by name',
  })
  .input(StoreId)
  .output(z.object({ items: z.array(Category) }))
  .handler(async ({ input, context: { inOrg, ...shopper } }) => {
    await inOrg((tx) => storeOf(tx, shopper, input.storeId));

    const { data } = await core
      .forOrg(shopper.orgId)
      .productCategories.list()
      .catch(passCoreError('product categories'));

    return { items: data.map(({ id, code, name, parentId }) => ({ id, code, name, parentId })) };
  });

const catalog = customer
  .route({
    method: 'GET',
    path: '/me/stores/{storeId}/catalog',
    summary:
      'What a store may order, the goods in stock first: each product’s price, whether it is in stock, low or out, and whether the store may buy it (alcohol needs a licence)',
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
      const place = { orgId: shopper.orgId, branchId };

      const { all } = await stockedFirst(
        tx,
        place,
        await catalogProducts(tx, shopper.orgId, input),
      );

      return {
        items: await shopRows(
          tx,
          { ...place, licensed: store.alcoholLicensed },
          all.slice(input.cursor, input.cursor + input.limit),
        ),
        nextCursor: all.length > input.cursor + input.limit ? input.cursor + input.limit : null,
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
      const found = await catalogProducts(tx, shopper.orgId, { productIds: [input.productId] });

      const [row] = await shopRows(
        tx,
        { orgId: shopper.orgId, branchId, licensed: store.alcoholLicensed },
        found,
      );

      if (!row) throw new ORPCError('NOT_FOUND', { message: 'No such product' });

      const named = await lookupProducts(shopper.orgId, [input.productId]);

      return { ...row, description: named.get(input.productId)?.description ?? '' };
    }),
  );

export const shopRoutes = { categories, catalog, product };
