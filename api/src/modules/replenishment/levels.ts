import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { purchaseOrderLines, purchaseOrders, stockLevels, stockMoves } from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { productMatches } from '#/modules/products/products.ts';
import { reads, writes } from '#/orpc.ts';
import { reservedOf } from '#/modules/stock/reservations.ts';

const { orgId: _orgId, ...columns } = getTableColumns(stockLevels);

const onHand =
  sql`(select coalesce(sum(moved.quantity), 0) from ${stockMoves} moved where moved.product_id = ${stockLevels}.product_id and moved.branch_id = ${stockLevels}.branch_id)`.mapWith(
    Number,
  );

const reserved = reservedOf(stockLevels);

const available = sql`(${onHand} - ${reserved})`.mapWith(Number);

const onOrder =
  sql`(select coalesce(sum(line.quantity - line.received_quantity), 0) from ${purchaseOrderLines} line join ${purchaseOrders} po on po.id = line.order_id where po.status in ('draft', 'ordered') and po.branch_id = ${stockLevels}.branch_id and line.product_id = ${stockLevels}.product_id)`.mapWith(
    Number,
  );

const position = sql`(${available} + ${onOrder})`;

const toOrder =
  sql`(case when ${position} < ${stockLevels.minQuantity} then greatest(${stockLevels.maxQuantity} - ${position}, 0) else 0 end)`.mapWith(
    Number,
  );

export const levelColumns = { ...columns, onHand, reserved, available, onOrder, toOrder };

const FILTER_FIELDS = {
  'subject.productId': { type: 'product', expr: stockLevels.productId },
  'subject.branchId': { type: 'select', expr: stockLevels.branchId },
  'subject.supplierId': { type: 'company', expr: stockLevels.supplierId },
  'subject.belowMin': { type: 'boolean', expr: sql`(${toOrder} > 0)` },
} satisfies FilterFields;

const StockLevel = createSelectSchema(stockLevels).omit({ orgId: true }).extend({
  onHand: z.number(),
  reserved: z.number(),
  available: z.number(),
  onOrder: z.number(),
  toOrder: z.number(),
});

const Id = z.string().trim().min(1).max(100);

const LevelInput = z
  .object({
    productId: Id,
    branchId: Id,
    minQuantity: z.number().min(0),
    maxQuantity: z.number().min(0),
    supplierId: Id.nullish(),
  })
  .refine((level) => level.maxQuantity >= level.minQuantity, {
    message: 'The maximum is at least the minimum',
    path: ['maxQuantity'],
  });

const list = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List reorder rules with stock and what to reorder' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(StockLevel), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    const offset = input.cursor ?? 0;

    const rows = await tx
      .select(levelColumns)
      .from(stockLevels)
      .where(
        and(
          compileFilter(FILTER_FIELDS, input.filter),
          productMatches(stockLevels.productId, input.search),
        ),
      )
      .orderBy(desc(toOrder), stockLevels.productId, stockLevels.branchId)
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'Get one reorder rule with its product’s stock' })
  .input(z.object({ id: z.string() }))
  .output(StockLevel)
  .handler(async ({ input, context: { tx } }) => {
    const [level] = await tx
      .select(levelColumns)
      .from(stockLevels)
      .where(eq(stockLevels.id, input.id));

    if (!level) throw new ORPCError('NOT_FOUND', { message: 'No such reorder rule' });

    return level;
  });

const set = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Set a product’s reorder rule in a branch' })
  .input(LevelInput)
  .output(StockLevel)
  .handler(async ({ input, context: { tx, member } }) => {
    const fields = { ...input, supplierId: input.supplierId ?? null, updatedBy: member.userId };

    if (fields.supplierId) await activeCompanyOf(tx, fields.supplierId);

    const [saved] = await tx
      .insert(stockLevels)
      .values({ ...fields, orgId: member.orgId })
      .onConflictDoUpdate({
        target: [stockLevels.orgId, stockLevels.productId, stockLevels.branchId],
        set: fields,
      })
      .returning({ id: stockLevels.id });

    const [level] = saved
      ? await tx.select(levelColumns).from(stockLevels).where(eq(stockLevels.id, saved.id))
      : [];

    if (!level) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return level;
  });

const remove = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Delete a reorder rule' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    const [gone] = await tx
      .delete(stockLevels)
      .where(eq(stockLevels.id, input.id))
      .returning({ id: stockLevels.id });

    if (!gone) throw new ORPCError('NOT_FOUND', { message: 'No such reorder rule' });

    return gone;
  });

export const levelProcedures = { list, get, set, remove };
