import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { and, desc, eq, getTableColumns, sql, type Table } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { stockReservations } from '#/db/schema.ts';
import { productMatches } from '#/modules/products/products.ts';
import { reads } from '#/orpc.ts';
import type { Reference, Wanted } from './referenced.ts';

export const reserve = async (
  tx: Tx,
  orgId: string,
  reference: Reference & { note: string },
  wanted: Wanted[],
) => {
  const { referenceType, referenceId, note } = reference;

  await tx
    .delete(stockReservations)
    .where(
      and(
        eq(stockReservations.referenceType, referenceType),
        eq(stockReservations.referenceId, referenceId),
      ),
    );

  if (wanted.length === 0) return;

  await tx
    .insert(stockReservations)
    .values(wanted.map((line) => ({ ...line, orgId, referenceType, referenceId, note })));
};

export const reservedOf = (outer: Table) =>
  sql`(select coalesce(sum(held.quantity), 0) from ${stockReservations} held where held.product_id = ${outer}.product_id and held.branch_id = ${outer}.branch_id)`.mapWith(
    Number,
  );

const FILTER_FIELDS = {
  'subject.productId': { type: 'product', expr: stockReservations.productId },
  'subject.branchId': { type: 'select', expr: stockReservations.branchId },
  'subject.createdAt': { type: 'date', expr: stockReservations.createdAt },
} satisfies FilterFields;

const { orgId: _orgId, ...columns } = getTableColumns(stockReservations);

const Reservation = createSelectSchema(stockReservations).omit({ orgId: true });

const reservations = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List the goods open orders hold, newest first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(Reservation), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    const offset = input.cursor ?? 0;

    const rows = await tx
      .select(columns)
      .from(stockReservations)
      .where(
        and(
          compileFilter(FILTER_FIELDS, input.filter),
          productMatches(stockReservations.productId, input.search),
        ),
      )
      .orderBy(desc(stockReservations.createdAt), desc(stockReservations.id))
      .limit(input.limit + 1)
      .offset(offset);

    const more = rows.length > input.limit;

    return {
      items: rows.slice(0, input.limit),
      nextCursor: more ? offset + input.limit : null,
    };
  });

export const reservationProcedures = { reservations };
