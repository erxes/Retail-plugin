import { escapeLike } from '@erxes/plugin-sdk/filter';
import { and, asc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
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
      search: z.string().trim().max(200).optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(CatalogRow), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const brands = (await repOf(tx, member.userId))?.supplierIds ?? [];
    const like = input.search ? `%${escapeLike(input.search)}%` : undefined;

    const onHand = sql<number>`(select coalesce(sum(${stockMoves.quantity}), 0) from ${stockMoves} where ${stockMoves.productId} = ${products}.id and ${withinPlace(stockMoves.branchId, input.branchId)})`;

    const held = sql<number>`(select coalesce(sum(${stockReservations.quantity}), 0) from ${stockReservations} where ${stockReservations.productId} = ${products}.id and ${withinPlace(stockReservations.branchId, input.branchId)})`;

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
        onHand: onHand.mapWith(Number),
        free: sql<number>`(${onHand} - ${held})`.mapWith(Number),
        gateBranchId: productPlaces.gateBranchId,
        restockAt:
          sql<Date | null>`(select min(${purchaseOrders.expectedAt}) from ${purchaseOrders} join ${purchaseOrderLines} on ${purchaseOrderLines.orderId} = ${purchaseOrders.id} where ${purchaseOrders.status} = 'ordered' and ${purchaseOrders.branchId} = ${input.branchId} and ${purchaseOrderLines.productId} = ${products}.id and ${purchaseOrderLines.receivedQuantity} < ${purchaseOrderLines.quantity})`.mapWith(
            purchaseOrders.expectedAt,
          ),
      })
      .from(products)
      .leftJoin(
        productPlaces,
        and(
          eq(productPlaces.productId, products.id),
          eq(productPlaces.warehouseBranchId, input.branchId),
        ),
      )
      .where(
        and(
          eq(products.status, 'active'),
          input.categoryId ? eq(products.categoryId, input.categoryId) : undefined,
          brands.length > 0 ? inArray(products.supplierId, brands) : undefined,
          like
            ? or(
                ilike(products.name, like),
                ilike(products.code, like),
                ilike(products.barcode, like),
              )
            : undefined,
        ),
      )
      .orderBy(asc(products.name), asc(products.id))
      .limit(input.limit + 1)
      .offset(offset);

    const page = rows.slice(0, input.limit);

    const prices = new Map(
      (
        await pricesOf(
          tx,
          input.branchId,
          page.map((row) => ({ productId: row.productId, quantity: 1 })),
        )
      ).map((price) => [price.productId, price.unitPrice]),
    );

    return {
      items: page.map((row) => ({ ...row, unitPrice: prices.get(row.productId) ?? null })),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

export const catalogProcedures = { list };
