import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { places, productPlaces, products } from '#/db/schema.ts';
import { productMatches } from '#/modules/products/products.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { warehouseOf } from './places.ts';

const Id = z.string().trim().min(1).max(100);

const ProductPlace = z.object({
  productId: z.string(),
  warehouseBranchId: z.string(),
  gateBranchId: z.string().nullable(),
});

const list = reads(PERMISSIONS.stockView, PERMISSIONS.placeManage)
  .route({
    method: 'GET',
    summary:
      'List a warehouse’s products with the gate each sits at; the warehouse as the gate lists the unplaced ones',
  })
  .input(
    z.object({
      warehouseBranchId: Id,
      gateBranchId: Id.optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(ProductPlace), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    await warehouseOf(tx, input.warehouseBranchId);

    const offset = input.cursor ?? 0;
    const at = sql`coalesce(${productPlaces.gateBranchId}, ${input.warehouseBranchId})`;
    const fields = { 'subject.gateBranchId': { type: 'select', expr: at } } satisfies FilterFields;

    const rows = await tx
      .select({
        productId: products.id,
        warehouseBranchId: sql<string>`${input.warehouseBranchId}::text`,
        gateBranchId: productPlaces.gateBranchId,
      })
      .from(products)
      .leftJoin(
        productPlaces,
        and(
          eq(productPlaces.productId, products.id),
          eq(productPlaces.warehouseBranchId, input.warehouseBranchId),
        ),
      )
      .where(
        and(
          eq(products.status, 'active'),
          productMatches(products.id, input.search),
          input.gateBranchId ? eq(at, input.gateBranchId) : undefined,
          compileFilter(fields, input.filter),
        ),
      )
      .orderBy(asc(products.name), asc(products.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const set = writes(PERMISSIONS.placeManage)
  .route({
    summary:
      'Put products at one of a warehouse’s gates, or take them off it; goods that come in later go there',
  })
  .input(
    z.object({
      warehouseBranchId: Id,
      gateBranchId: Id.nullable(),
      productIds: z.array(Id).min(1).max(500),
    }),
  )
  .output(z.object({ count: z.number() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await warehouseOf(tx, input.warehouseBranchId);

    const productIds = [...new Set(input.productIds)];

    const found = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, productIds));

    if (found.length !== productIds.length)
      throw new ORPCError('NOT_FOUND', { message: 'A product is not in the catalog' });

    if (input.gateBranchId === null) {
      const removed = await tx
        .delete(productPlaces)
        .where(
          and(
            eq(productPlaces.warehouseBranchId, input.warehouseBranchId),
            inArray(productPlaces.productId, productIds),
          ),
        )
        .returning({ id: productPlaces.id });

      return { count: removed.length };
    }

    const [gate] = await tx
      .select({ kind: places.kind, parentBranchId: places.parentBranchId })
      .from(places)
      .where(eq(places.branchId, input.gateBranchId));

    if (gate?.kind !== 'gate' || gate.parentBranchId !== input.warehouseBranchId)
      throw new ORPCError('BAD_REQUEST', { message: 'The gate is not one of this warehouse’s' });

    const values = { gateBranchId: input.gateBranchId, updatedBy: member.userId };

    const placed = await tx
      .insert(productPlaces)
      .values(
        productIds.map((productId) => ({
          ...values,
          orgId: member.orgId,
          warehouseBranchId: input.warehouseBranchId,
          productId,
        })),
      )
      .onConflictDoUpdate({
        target: [productPlaces.orgId, productPlaces.warehouseBranchId, productPlaces.productId],
        set: values,
      })
      .returning({ id: productPlaces.id });

    return { count: placed.length };
  });

export const productPlaceProcedures = { list, set };
