import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { productTerms } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { productGates } from '#/modules/places/gateRows.ts';
import { stockPlaceOf } from '#/modules/places/places.ts';
import {
  type CatalogProduct,
  listProducts,
  type ProductFilter,
} from '#/modules/products/catalogCopy.ts';
import { lineProduct } from '#/modules/products/core.ts';
import { termsOf } from '#/modules/products/terms.ts';
import { repOf } from '#/modules/reps/reps.ts';
import { pricesOf } from '#/modules/selling/prices.ts';
import { stockIn } from '#/modules/stock/core.ts';
import { stockedAt } from '#/modules/stock/present.ts';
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
  /** On its way to the place: a transfer on the road, goods a driver brings back. */
  coming: z.number(),
  /** The gate it is picked at in a warehouse; none is the general list. */
  gateId: z.string().nullable(),
});

interface CatalogFilter extends ProductFilter {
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

  return (await listProducts(orgId, filter)).filter(
    ({ id }) => (!supplied || supplied.has(id)) && (!named || named.has(id)),
  );
};

/** The place a catalog sells from, in its organisation. */
interface CatalogPlace {
  orgId: string;
  branchId: string;
}

/** The products a place has on hand or on their way in first, then the rest. */
export const stockedFirst = async (
  tx: Tx,
  { orgId, branchId }: CatalogPlace,
  products: CatalogProduct[],
) => {
  const here = await stockedAt(tx, orgId, await stockPlaceOf(tx, branchId));
  const stocked = products.filter((product) => here.has(product.id));

  return { stocked, all: [...stocked, ...products.filter((product) => !here.has(product.id))] };
};

/**
 * Each product as a place sells it: its price for one unit there now, its stock at the place's
 * branch and department (on hand, free for a sale, on its way), its gate and retail's terms.
 */
export const catalogRows = async (
  tx: Tx,
  { orgId, branchId }: CatalogPlace,
  products: CatalogProduct[],
) => {
  const ids = products.map((product) => product.id);
  const terms = await termsOf(tx, ids);
  const stock = await stockIn(orgId, [await stockPlaceOf(tx, branchId)], ids);
  const gateOf = await productGates(tx, branchId, ids);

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
      gateId: gateOf(product.id),
    };
  });
};

const list = reads(PERMISSIONS.productView)
  .route({
    method: 'GET',
    summary:
      'What a place sells, the goods it has first: each product’s price, its stock there (on hand, free, on its way) and the gate it is picked at. A brand rep sees their suppliers’ goods only',
  })
  .input(
    z.object({
      branchId: z.string(),
      categoryId: z.string().optional(),
      productIds: z.array(z.string().trim().min(1).max(100)).max(500).optional(),
      search: z.string().trim().max(200).optional(),
      /** Only the goods the place has on hand or on their way in. */
      stocked: z
        .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
        .default(false),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(
    z.object({
      items: z.array(CatalogRow),
      nextCursor: z.number().nullable(),
      totalCount: z.number(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    await checkReach(member, input.branchId);

    const offset = input.cursor ?? 0;
    const supplierIds = (await repOf(tx, member.userId))?.supplierIds ?? [];
    const place = { orgId: member.orgId, branchId: input.branchId };

    const { stocked, all } = await stockedFirst(
      tx,
      place,
      await catalogProducts(tx, member.orgId, { ...input, supplierIds }),
    );

    const found = input.stocked ? stocked : all;

    return {
      items: await catalogRows(tx, place, found.slice(offset, offset + input.limit)),
      nextCursor: found.length > offset + input.limit ? offset + input.limit : null,
      totalCount: found.length,
    };
  });

export const catalogProcedures = { list };
