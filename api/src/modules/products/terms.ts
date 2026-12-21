import { Product as CoreProductRow } from '@erxes/core-contract';
import { inArray } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { productTerms } from '#/db/schema.ts';
import { BOX, type CoreProduct, lookupProducts } from './core.ts';

/** What retail alone knows of a product. */
export const Terms = createSelectSchema(productTerms).pick({
  supplierId: true,
  alcohol: true,
  cityTax: true,
  classificationCode: true,
});

export type Terms = z.infer<typeof Terms>;

const NO_TERMS: Terms = {
  supplierId: null,
  alcohol: false,
  cityTax: false,
  classificationCode: null,
};

/** A product as retail shows it: core's, with retail's own terms beside it. */
export const Product = CoreProductRow.pick({
  id: true,
  name: true,
  unit: true,
  price: true,
  currency: true,
  stockTracking: true,
  status: true,
})
  .extend(Terms.shape)
  .extend({
    code: z.string(),
    barcode: z.string().nullable(),
    categoryId: z.string().nullable(),
    weightGrams: z.number().nullable(),
    packSize: z.number().nullable(),
    description: z.string(),
    createdAt: z.date(),
    updatedAt: z.date(),
  });

export type Product = z.infer<typeof Product>;

/** Core's product with retail's terms, as one row. */
export const retailProduct = (product: CoreProduct, terms: Terms = NO_TERMS): Product => ({
  id: product.id,
  code: product.code ?? '',
  name: product.name,
  barcode: product.barcodes[0] ?? null,
  categoryId: product.categoryId,
  unit: product.unit,
  price: product.price,
  currency: product.currency,
  weightGrams: product.weightGrams,
  packSize: product.subUnits.find((one) => one.unit === BOX)?.ratio ?? null,
  stockTracking: product.stockTracking,
  status: product.status,
  description: product.description ?? '',
  supplierId: terms.supplierId,
  alcohol: terms.alcohol,
  cityTax: terms.cityTax,
  classificationCode: terms.classificationCode,
  createdAt: new Date(product.createdAt),
  updatedAt: new Date(product.updatedAt),
});

/** Retail's terms of these products, by product id. */
export const termsOf = async (tx: Tx, productIds: string[]) => {
  const rows = productIds.length
    ? await tx
        .select({
          productId: productTerms.productId,
          supplierId: productTerms.supplierId,
          alcohol: productTerms.alcohol,
          cityTax: productTerms.cityTax,
          classificationCode: productTerms.classificationCode,
        })
        .from(productTerms)
        .where(inArray(productTerms.productId, [...new Set(productIds)]))
    : [];

  return new Map(rows.map(({ productId, ...terms }) => [productId, terms]));
};

/** Retail's products by id, from core with their terms: archived ones too. */
export const productsOf = async (tx: Tx, orgId: string, ids: Iterable<string>) => {
  const unique = [...new Set(ids)];
  const [found, terms] = await Promise.all([lookupProducts(orgId, unique), termsOf(tx, unique)]);

  return new Map(
    [...found.values()].map((product) => [
      product.id,
      retailProduct(product, terms.get(product.id)),
    ]),
  );
};
