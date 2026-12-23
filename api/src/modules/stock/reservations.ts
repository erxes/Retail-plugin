import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isAmong } from '#/db/ids.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { orderLines, orders } from '#/db/schema.ts';
import { reachOf, withinReach } from '#/modules/places/access.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { reads } from '#/orpc.ts';

/** Where an open order's line holds its goods: the place it leaves from. */
const heldAt = orders.branchId;

/** Orders that hold their goods: drafts, and accepted ones until they ship. */
export const holding = inArray(orders.status, ['draft', 'accepted']);

const FILTER_FIELDS = {
  'subject.productId': { type: 'product', expr: orderLines.productId },
  'subject.branchId': { type: 'select', expr: heldAt },
  'subject.createdAt': { type: 'date', expr: orders.createdAt },
} satisfies FilterFields;

const Reservation = z.object({
  id: z.string(),
  referenceType: z.string(),
  referenceId: z.string(),
  note: z.string(),
  branchId: z.string(),
  productId: z.string(),
  quantity: z.number(),
  createdAt: z.date(),
});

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
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;

    const matching = input.search
      ? (await listProducts(member.orgId, input)).map((product) => product.id)
      : null;

    const rows = await tx
      .select({
        id: orderLines.id,
        referenceType: sql<string>`'retail.' || ${orders.kind} || '_order'`,
        referenceId: orders.id,
        note: orders.number,
        branchId: heldAt,
        productId: orderLines.productId,
        quantity: orderLines.quantity,
        createdAt: orders.createdAt,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(
        and(
          holding,
          withinReach(await reachOf(member), orders.branchId),
          compileFilter(FILTER_FIELDS, input.filter),
          matching ? isAmong(orderLines.productId, matching) : undefined,
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orderLines.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

export const reservationProcedures = { reservations };
