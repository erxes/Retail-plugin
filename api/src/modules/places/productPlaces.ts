import { compileFilter, type FilterFields, FilterParam, textArray } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { places, productPlaces } from '#/db/schema.ts';
import { catalogProducts } from '#/modules/catalog/catalog.ts';
import { lookupProducts } from '#/modules/products/core.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { warehouseOf } from './places.ts';

const Id = z.string().trim().min(1).max(100);

const ProductPlace = z.object({
  productId: z.string(),
  warehouseBranchId: z.string(),
  gateBranchId: z.string().nullable(),
});

const Placed = z.array(ProductPlace.omit({ warehouseBranchId: true }));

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
  .handler(async ({ input, context: { tx, member } }) => {
    await warehouseOf(tx, input.warehouseBranchId);

    const offset = input.cursor ?? 0;
    const at = sql`coalesce(${productPlaces.gateBranchId}, ${input.warehouseBranchId})`;
    const fields = { 'subject.gateBranchId': { type: 'select', expr: at } } satisfies FilterFields;

    // Core's active products by name, with the gate each sits at here: a list SQL can filter.
    const ids = (await catalogProducts(tx, member.orgId, { search: input.search })).map(
      (product) => product.id,
    );

    const { rows } = await tx.execute(sql`
      select listed.product_id as "productId", ${productPlaces.gateBranchId} as "gateBranchId"
      from unnest(${textArray(ids)}::text[]) with ordinality as listed(product_id, position)
      left join ${productPlaces} on ${productPlaces.productId} = listed.product_id
        and ${productPlaces.warehouseBranchId} = ${input.warehouseBranchId}
      where ${
        and(
          input.gateBranchId ? eq(at, input.gateBranchId) : undefined,
          compileFilter(fields, input.filter),
        ) ?? sql`true`
      }
      order by listed.position
      limit ${input.limit + 1} offset ${offset}`);

    const placed = Placed.parse(rows);

    return {
      items: placed
        .slice(0, input.limit)
        .map((row) => ({ ...row, warehouseBranchId: input.warehouseBranchId })),
      nextCursor: placed.length > input.limit ? offset + input.limit : null,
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

    const found = await lookupProducts(member.orgId, productIds);

    if (found.size !== productIds.length)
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
