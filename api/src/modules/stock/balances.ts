import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { and, desc, eq, getTableColumns, gt, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { stockDocuments, stockMoves } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { productMatches } from '#/modules/products/products.ts';
import { reads } from '#/orpc.ts';
import { quantitySum, valueSum } from './ledger.ts';
import { reservedOf } from './reservations.ts';

const { orgId: _orgId, ...moveColumns } = getTableColumns(stockMoves);

const IdList = z
  .string()
  .transform((value) => value.split(',').filter(Boolean))
  .pipe(z.array(z.string().min(1)).max(100));

const FILTER_FIELDS = {
  'subject.productId': { type: 'product', expr: stockMoves.productId },
  'subject.branchId': { type: 'select', expr: stockMoves.branchId },
} satisfies FilterFields;

const Balance = z.object({
  productId: z.string(),
  branchId: z.string(),
  quantity: z.number(),
  value: z.number(),
  reserved: z.number(),
});

const LOT_FILTER_FIELDS = {
  'subject.productId': { type: 'product', expr: stockMoves.productId },
  'subject.branchId': { type: 'select', expr: stockMoves.branchId },
  'subject.expiresAt': { type: 'date', expr: stockMoves.expiresAt },
} satisfies FilterFields;

const LotBalance = z.object({
  productId: z.string(),
  branchId: z.string(),
  lotNumber: z.string(),
  expiresAt: z.date().nullable(),
  quantity: z.number(),
  value: z.number(),
});

const Move = createSelectSchema(stockMoves)
  .omit({ orgId: true })
  .extend({ documentNumber: z.string(), documentKind: z.string() });

const balances = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: "List products' stock by branch, from the ledger" })
  .input(
    z.object({
      branchId: z.string().optional(),
      productIds: IdList.optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(Balance), nextCursor: z.string().nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    const [afterProduct, afterBranch] = input.cursor?.split(':') ?? [];

    const after =
      afterProduct && afterBranch
        ? sql`(${stockMoves.productId}, ${stockMoves.branchId}) > (${afterProduct}, ${afterBranch})`
        : undefined;

    const rows = await tx
      .select({
        productId: stockMoves.productId,
        branchId: stockMoves.branchId,
        quantity: quantitySum,
        value: valueSum,
        reserved: reservedOf(stockMoves),
      })
      .from(stockMoves)
      .where(
        and(
          inPlace(stockMoves.branchId, input.branchId),
          input.productIds?.length ? inArray(stockMoves.productId, input.productIds) : undefined,
          compileFilter(FILTER_FIELDS, input.filter),
          productMatches(stockMoves.productId, input.search),
          after,
        ),
      )
      .groupBy(stockMoves.productId, stockMoves.branchId)
      .having(ne(quantitySum, 0))
      .orderBy(stockMoves.productId, stockMoves.branchId)
      .limit(input.limit + 1);

    const page = rows.slice(0, input.limit);
    const last = page.at(-1);

    return {
      items: page,
      nextCursor: rows.length > input.limit && last ? `${last.productId}:${last.branchId}` : null,
    };
  });

const moves = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List stock moves, newest first' })
  .input(
    z.object({
      productId: z.string().optional(),
      branchId: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(Move) }))
  .handler(async ({ input, context: { tx } }) => {
    const items = await tx
      .select({
        ...moveColumns,
        documentNumber: stockDocuments.number,
        documentKind: stockDocuments.kind,
      })
      .from(stockMoves)
      .innerJoin(stockDocuments, eq(stockDocuments.id, stockMoves.documentId))
      .where(
        and(
          input.productId ? eq(stockMoves.productId, input.productId) : undefined,
          inPlace(stockMoves.branchId, input.branchId),
        ),
      )
      .orderBy(desc(stockMoves.movedAt), desc(stockMoves.id))
      .limit(input.limit);

    return { items };
  });

const lots = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List the lots left in stock, the first to expire first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(LotBalance), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    const offset = input.cursor ?? 0;

    const rows = await tx
      .select({
        productId: stockMoves.productId,
        branchId: stockMoves.branchId,
        lotNumber: sql<string>`${stockMoves.lotNumber}`,
        expiresAt: stockMoves.expiresAt,
        quantity: quantitySum,
        value: valueSum,
      })
      .from(stockMoves)
      .where(
        and(
          isNotNull(stockMoves.lotNumber),
          compileFilter(LOT_FILTER_FIELDS, input.filter),
          productMatches(stockMoves.productId, input.search),
        ),
      )
      .groupBy(
        stockMoves.productId,
        stockMoves.branchId,
        stockMoves.lotNumber,
        stockMoves.expiresAt,
      )
      .having(gt(quantitySum, 0))
      .orderBy(
        sql`${stockMoves.expiresAt} asc nulls last`,
        stockMoves.productId,
        stockMoves.branchId,
        stockMoves.lotNumber,
      )
      .offset(offset)
      .limit(input.limit + 1);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

export const balanceProcedures = { balances, moves, lots };
