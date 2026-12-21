import type { ProductWithValues } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { core } from '#/core.ts';
import { allPages } from '#/paging.ts';

/** A product as core keeps it for every plugin. */
export type CoreProduct = ProductWithValues;

/** Products core's lookup answers at once. */
const LOOKUP_MAX = 100;

/** Products a search hands on as ids: enough for a list's filter, never a whole catalog. */
const SEARCH_MAX = 500;

/** The sub-unit a product's pieces in a box are kept as in core. */
export const BOX = 'box';

export const catalogOf = (orgId: string) => core.forOrg(orgId).products;

/** A product as an order line keeps it: what the order's papers print, and its weight for the truck. */
export const lineProduct = (product: CoreProduct) => ({
  name: product.name,
  code: product.code,
  barcode: product.barcodes[0] ?? null,
  unit: product.unit,
  packSize: product.subUnits.find((one) => one.unit === BOX)?.ratio ?? null,
  weightGrams: product.weightGrams,
});

const chunksOf = (ids: string[]) =>
  Array.from({ length: Math.ceil(ids.length / LOOKUP_MAX) }, (_, index) =>
    ids.slice(index * LOOKUP_MAX, (index + 1) * LOOKUP_MAX),
  );

/** Core's products by id, archived ones too. */
export const lookupProducts = async (orgId: string, ids: Iterable<string>) => {
  const pages = await Promise.all(
    chunksOf([...new Set(ids)]).map((chunk) =>
      catalogOf(orgId)
        .lookup({ ids: chunk.join(',') })
        .catch(passCoreError('products')),
    ),
  );

  return new Map(pages.flatMap((page) => page.data).map((product) => [product.id, product]));
};

/** Active products retail uses, matching a search and in a category (and those under it). */
const pagesOf = (
  orgId: string,
  filter: { search?: string | undefined; categoryId?: string | undefined },
  max: number,
) =>
  allPages(
    (cursor) =>
      catalogOf(orgId)
        .list({ ...filter, limit: LOOKUP_MAX, cursor })
        .catch(passCoreError('products')),
    max,
  );

/** The products retail uses whose name, code or barcode has `search`, as ids. */
export const productIdsMatching = async (orgId: string, search: string) =>
  (await pagesOf(orgId, { search }, SEARCH_MAX)).map((product) => product.id);

/** Products a catalog reads at most: past it, a catalog asks a search or a category first. */
const CATALOG_MAX = 5000;

/** Every active product retail uses, matching a search and in a category (and those under it). */
export const listProducts = (
  orgId: string,
  filter: { search?: string | undefined; categoryId?: string | undefined },
) => pagesOf(orgId, filter, CATALOG_MAX);
