import { escapeLike } from '@erxes/plugin-sdk/filter';
import { and, asc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  PRODUCT_UNITS,
  productPlaces,
  products,
  purchaseOrderLines,
  purchaseOrders,
  stockMoves,
  stockReservations,
} from '#/db/schema.ts';
import { withinPlace } from '#/modules/places/leaves.ts';
import { repOf } from '#/modules/reps/reps.ts';
import { pricesOf } from '#/modules/selling/prices.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const CatalogRow = z.object({
  productId: z.string(),
  code: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
  unit: z.enum(PRODUCT_UNITS),
  packSize: z.number().nullable(),
  weightGrams: z.number().nullable(),
  categoryId: z.string().nullable(),
  supplierId: z.string().nullable(),
  alcohol: z.boolean(),
  unitPrice: z.number().nullable(),
  onHand: z.number(),
  free: z.number(),
  gateBranchId: z.string().nullable(),
  restockAt: z.date().nullable(),
});

/**
 * A product's stock over a place and its gates: on hand, free (less what open orders hold), and
 * the earliest day a sent purchase order brings more there.
 */
const stockOf = (branchId: string) => {
  const onHand = sql<number>`(select coalesce(sum(${stockMoves.quantity}), 0) from ${stockMoves} where ${stockMoves.productId} = ${products}.id and ${withinPlace(stockMoves.branchId, branchId)})`;

  const held = sql<number>`(select coalesce(sum(${stockReservations.quantity}), 0) from ${stockReservations} where ${stockReservations.productId} = ${products}.id and ${withinPlace(stockReservations.branchId, branchId)})`;

  return {
    onHand,
    free: sql<number>`(${onHand} - ${held})`,
    restockAt:
      sql<Date | null>`(select min(${purchaseOrders.expectedAt}) from ${purchaseOrders} join ${purchaseOrderLines} on ${purchaseOrderLines.orderId} = ${purchaseOrders.id} where ${purchaseOrders.status} = 'ordered' and ${purchaseOrders.branchId} = ${branchId} and ${purchaseOrderLines.productId} = ${products}.id and ${purchaseOrderLines.receivedQuantity} < ${purchaseOrderLines.quantity})`.mapWith(
        purchaseOrders.expectedAt,
      ),
  };
};

interface CatalogFilter {
  categoryId?: string | undefined;
  search?: string | undefined;
  productIds?: string[] | undefined;
  supplierIds?: string[];
}

/** Active products of a category, matching a search, among some ids or suppliers. */
const catalogWhere = (filter: CatalogFilter) => {
  const like = filter.search ? `%${escapeLike(filter.search)}%` : undefined;

  return and(
    eq(products.status, 'active'),
    filter.categoryId ? eq(products.categoryId, filter.categoryId) : undefined,
    filter.productIds ? inArray(products.id, filter.productIds) : undefined,
    filter.supplierIds?.length ? inArray(products.supplierId, filter.supplierIds) : undefined,
    like
      ? or(ilike(products.name, like), ilike(products.code, like), ilike(products.barcode, like))
      : undefined,
  );
};

/** Each row with its unit price at the place now, for one unit; null without a price. */
const withPrices = async <T extends { productId: string }>(tx: Tx, branchId: string, rows: T[]) => {
  const prices = new Map(
    (
      await pricesOf(
        tx,
        branchId,
        rows.map((row) => ({ productId: row.productId, quantity: 1 })),
      )
    ).map((price) => [price.productId, price.unitPrice]),
  );

  return rows.map((row) => ({ ...row, unitPrice: prices.get(row.productId) ?? null }));
};

const list = reads(PERMISSIONS.productView)
  .route({
    method: 'GET',
    summary:
      'What a place sells: each product’s price, stock and free stock over the place and its gates, its gate, and when more arrives. A brand rep sees their suppliers’ goods only',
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
    const stock = stockOf(input.branchId);

    const rows = await tx
      .select({
        productId: products.id,
        code: products.code,
        name: products.name,
        barcode: products.barcode,
        unit: products.unit,
        packSize: products.packSize,
        weightGrams: products.weightGrams,
        categoryId: products.categoryId,
        supplierId: products.supplierId,
        alcohol: products.alcohol,
        onHand: stock.onHand.mapWith(Number),
        free: stock.free.mapWith(Number),
        gateBranchId: productPlaces.gateBranchId,
        restockAt: stock.restockAt,
      })
      .from(products)
      .leftJoin(
        productPlaces,
        and(
          eq(productPlaces.productId, products.id),
          eq(productPlaces.warehouseBranchId, input.branchId),
        ),
      )
      .where(catalogWhere({ ...input, supplierIds }))
      .orderBy(asc(products.name), asc(products.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: await withPrices(tx, input.branchId, rows.slice(0, input.limit)),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

export const catalogProcedures = { list };
