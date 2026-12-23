import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { gates, places, productPlaces } from '#/db/schema.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { lookupProducts } from '#/modules/products/core.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkReach, reachOf, reaches } from './access.ts';
import { liveGateOf } from './gates.ts';
import { unitsOf, warehouseOf } from './places.ts';

const Id = z.string().trim().min(1).max(100);

/** Which gate picks a product in a warehouse; none is the general list («Хуваарилаагүй»). */
const ProductPlace = z.object({
  productId: z.string(),
  warehouseBranchId: z.string(),
  gateId: z.string().nullable(),
});

const Placed = z.array(
  ProductPlace.omit({ warehouseBranchId: true }).extend({ total: z.coerce.number() }),
);

const list = reads(PERMISSIONS.stockView, PERMISSIONS.placeManage)
  .route({
    method: 'GET',
    summary:
      'List a warehouse’s products with the gate each is picked at; `unplaced` lists those at no gate',
  })
  .input(
    z.object({
      warehouseBranchId: Id,
      gateId: Id.optional(),
      unplaced: z
        .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
        .optional(),
      search: z.string().trim().max(200).optional(),
      /** Core's category and those under it. */
      categoryId: Id.optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(
    z.object({
      items: z.array(ProductPlace),
      nextCursor: z.number().nullable(),
      totalCount: z.number(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    await warehouseOf(tx, input.warehouseBranchId);

    const offset = input.cursor ?? 0;
    // Goods at no gate are on the general list, «unplaced»: the filter names them so.
    const at = sql`coalesce(${productPlaces.gateId}, 'unplaced')`;
    const fields = { 'subject.gateId': { type: 'select', expr: at } } satisfies FilterFields;

    // Core's active products by name, with the gate each is at here: a list SQL can filter.
    const ids = (await listProducts(member.orgId, input)).map((product) => product.id);

    const { rows } = await tx.execute(sql`
      select listed.product_id as "productId", ${productPlaces.gateId} as "gateId",
        count(*) over () as "total"
      from unnest(${sql.param(ids)}::text[]) with ordinality as listed(product_id, position)
      left join ${productPlaces} on ${productPlaces.productId} = listed.product_id
        and ${productPlaces.warehouseBranchId} = ${input.warehouseBranchId}
      where ${
        and(
          input.gateId ? eq(productPlaces.gateId, input.gateId) : undefined,
          input.unplaced ? isNull(productPlaces.gateId) : undefined,
          compileFilter(fields, input.filter),
        ) ?? sql`true`
      }
      order by listed.position
      limit ${input.limit + 1} offset ${offset}`);

    const placed = Placed.parse(rows);

    return {
      items: placed.slice(0, input.limit).map(({ productId, gateId }) => ({
        productId,
        gateId,
        warehouseBranchId: input.warehouseBranchId,
      })),
      nextCursor: placed.length > input.limit ? offset + input.limit : null,
      totalCount: placed[0]?.total ?? 0,
    };
  });

const set = writes(PERMISSIONS.placeManage)
  .route({
    summary:
      'Put products at one of a warehouse’s gates, or on its general list (no gate). Their stock stays where it is: lists made from now on go to the new gate',
  })
  .input(
    z.object({
      warehouseBranchId: Id,
      gateId: Id.nullable(),
      productIds: z.array(Id).min(1).max(500),
    }),
  )
  .output(z.object({ count: z.number() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await checkReach(member, input.warehouseBranchId);
    await warehouseOf(tx, input.warehouseBranchId);

    const productIds = [...new Set(input.productIds)];

    const found = await lookupProducts(member.orgId, productIds);

    if (found.size !== productIds.length)
      throw new ORPCError('NOT_FOUND', { message: 'A product is not in the catalog' });

    if (input.gateId === null) {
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

    await liveGateOf(tx, input.warehouseBranchId, input.gateId);

    const values = { gateId: input.gateId, gateBranchId: null, updatedBy: member.userId };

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

const where = reads(PERMISSIONS.productView, PERMISSIONS.stockView, PERMISSIONS.placeManage)
  .route({
    method: 'GET',
    summary:
      'Where a product is picked in each warehouse the member works at: its gate, or none for the general list',
  })
  .input(z.object({ productId: Id }))
  .output(
    z.object({
      items: z.array(
        z.object({
          warehouseBranchId: z.string(),
          warehouseName: z.string(),
          gateId: z.string().nullable(),
          gateName: z.string().nullable(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const rows = await tx
      .select({ branchId: places.branchId, gateId: gates.id, gateName: gates.name })
      .from(places)
      .leftJoin(
        productPlaces,
        and(
          eq(productPlaces.warehouseBranchId, places.branchId),
          eq(productPlaces.productId, input.productId),
        ),
      )
      .leftJoin(gates, eq(gates.id, productPlaces.gateId))
      .where(eq(places.kind, 'warehouse'))
      .orderBy(asc(places.position), asc(places.createdAt));

    const reach = await reachOf(member);
    const units = await unitsOf(member.orgId);

    return {
      items: rows
        .filter((row) => reaches(reach, row.branchId))
        .map((row) => ({
          warehouseBranchId: row.branchId,
          warehouseName: units.get(row.branchId)?.name ?? row.branchId,
          gateId: row.gateId,
          gateName: row.gateName,
        })),
    };
  });

export const productPlaceProcedures = { list, set, where };
