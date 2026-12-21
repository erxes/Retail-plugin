import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { productPlaces, productTerms } from '#/db/schema.ts';
import { branchesWithin } from '#/modules/places/leaves.ts';
import {
  type CoreProduct,
  lineProduct,
  listProducts,
  lookupProducts,
} from '#/modules/products/core.ts';
import { termsOf } from '#/modules/products/terms.ts';
import { repOf } from '#/modules/reps/reps.ts';
import { pricesOf } from '#/modules/selling/prices.ts';
import { stockIn } from '#/modules/stock/core.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const CatalogRow = z.object({
  productId: z.string(),
  code: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
  unit: z.string(),
  packSize: z.number().nullable(),
  weightGrams: z.number().nullable(),
  categoryId: z.string().nullable(),
  supplierId: z.string().nullable(),
  alcohol: z.boolean(),
  unitPrice: z.number().nullable(),
  onHand: z.number(),
  free: z.number(),
  gateBranchId: z.string().nullable(),
});

export interface CatalogFilter {
  categoryId?: string | undefined;
  search?: string | undefined;
  productIds?: string[] | undefined;
  supplierIds?: string[];
}

const suppliedBy = async (tx: Tx, supplierIds: string[]) =>
  new Set(
    (
      await tx
        .select({ productId: productTerms.productId })
        .from(productTerms)
        .where(inArray(productTerms.supplierId, supplierIds))
    ).map((row) => row.productId),
  );

/**
 * The active products a catalog shows, by name: of a category (and those under it), matching a
 * search, among some ids or a brand rep's suppliers.
 */
export const catalogProducts = async (tx: Tx, orgId: string, filter: CatalogFilter) => {
  const supplied = filter.supplierIds?.length
    ? await suppliedBy(tx, filter.supplierIds)
    : undefined;

  const named = filter.productIds ? new Set(filter.productIds) : undefined;
  const allowed = (id: string) => (!supplied || supplied.has(id)) && (!named || named.has(id));
  const narrowed = filter.search || filter.categoryId || (!supplied && !named);

  const found = narrowed
    ? await listProducts(orgId, filter)
    : [...(await lookupProducts(orgId, [...(named ?? supplied ?? [])])).values()];

  return found
    .filter((product) => product.status === 'active' && allowed(product.id))
    .toSorted((one, other) => one.name.localeCompare(other.name) || one.id.localeCompare(other.id));
};

/**
 * Each product as a place sells it: its price for one unit there now, its stock over the place
 * and its gates (on hand, and free for a sale), its gate and retail's terms.
 */
export const catalogRows = async (
  tx: Tx,
  { orgId, branchId }: { orgId: string; branchId: string },
  products: CoreProduct[],
) => {
  const ids = products.map((product) => product.id);
  const terms = await termsOf(tx, ids);
  const stock = await stockIn(orgId, await branchesWithin(tx, branchId), ids);

  const placed = ids.length
    ? await tx
        .select({ productId: productPlaces.productId, gateBranchId: productPlaces.gateBranchId })
        .from(productPlaces)
        .where(
          and(eq(productPlaces.warehouseBranchId, branchId), inArray(productPlaces.productId, ids)),
        )
    : [];

  const gates = new Map(placed.map((row) => [row.productId, row.gateBranchId]));

  const prices = new Map(
    (
      await pricesOf(
        tx,
        new Map(products.map((product) => [product.id, product])),
        branchId,
        ids.map((productId) => ({ productId, quantity: 1 })),
      )
    ).map((price) => [price.productId, price.unitPrice]),
  );

  return products.map((product) => {
    const { name, code, barcode, unit, packSize, weightGrams } = lineProduct(product);

    return {
      productId: product.id,
      code: code ?? '',
      name,
      barcode,
      unit,
      packSize,
      weightGrams,
      categoryId: product.categoryId,
      supplierId: terms.get(product.id)?.supplierId ?? null,
      alcohol: terms.get(product.id)?.alcohol ?? false,
      unitPrice: prices.get(product.id) ?? null,
      ...stock(product.id),
      gateBranchId: gates.get(product.id) ?? null,
    };
  });
};

const list = reads(PERMISSIONS.productView)
  .route({
    method: 'GET',
    summary:
      'What a place sells: each product’s price, stock and free stock over the place and its gates, and its gate. A brand rep sees their suppliers’ goods only',
  })
  .input(
    z.object({
      branchId: z.string(),
      categoryId: z.string().optional(),
      productIds: z.array(z.string().trim().min(1).max(100)).max(500).optional(),
      search: z.string().trim().max(200).optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(CatalogRow), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const supplierIds = (await repOf(tx, member.userId))?.supplierIds ?? [];
    const found = await catalogProducts(tx, member.orgId, { ...input, supplierIds });

    return {
      items: await catalogRows(
        tx,
        { orgId: member.orgId, branchId: input.branchId },
        found.slice(offset, offset + input.limit),
      ),
      nextCursor: found.length > offset + input.limit ? offset + input.limit : null,
    };
  });

export const catalogProcedures = { list };
