import type { ProductWithValues } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { core } from '#/core.ts';
import { inChunks } from '#/paging.ts';

/** A product as core keeps it for every plugin. */
export type CoreProduct = ProductWithValues;

/** The sub-unit a product's pieces in a box are kept as in core. */
export const BOX = 'box';

export const catalogOf = (orgId: string) => core.forOrg(orgId).products;

/** Pieces in a box of it, or null for a product sold singly. */
export const packSizeOf = (product: Pick<CoreProduct, 'subUnits'>) =>
  product.subUnits.find((one) => one.unit === BOX)?.ratio ?? null;

/** A product as an order line keeps it: what the order's papers print, and its weight for the truck. */
export const lineProduct = (
  product: Pick<CoreProduct, 'name' | 'code' | 'barcodes' | 'unit' | 'subUnits' | 'weightGrams'>,
) => ({
  name: product.name,
  code: product.code,
  barcode: product.barcodes[0] ?? null,
  unit: product.unit,
  packSize: packSizeOf(product),
  weightGrams: product.weightGrams,
});

/** Core's products by id, archived ones too. */
export const lookupProducts = async (orgId: string, ids: Iterable<string>) => {
  const found = await inChunks(ids, (chunk) =>
    catalogOf(orgId)
      .lookup({ ids: chunk.join(',') })
      .then((page) => page.data, passCoreError('products')),
  );

  return new Map(found.map((product) => [product.id, product]));
};
