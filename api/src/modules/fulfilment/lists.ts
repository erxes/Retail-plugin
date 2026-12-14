import { QueryBoolean } from '@erxes/core-contract';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, inArray, type SQL, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  orders,
  PICK_STATUSES,
  pickLines,
  pickLists,
  places,
  PRODUCT_UNITS,
  products,
} from '#/db/schema.ts';
import type { orderWithLines } from '#/modules/selling/orders.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

type Line = Order['lines'][number];

const { orgId: _orgId, ...listColumns } = getTableColumns(pickLists);

const linesCount = (where: string) =>
  sql`(select count(*) from ${pickLines} line where line.pick_list_id = ${pickLists}.id and ${sql.raw(where)})`.mapWith(
    Number,
  );

const withOrder = {
  ...listColumns,
  orderNumber: orders.number,
  companyId: orders.companyId,
  companyName: companies.primaryName,
  zoneId: orders.zoneId,
  deliveryDate: orders.deliveryDate,
  linesTotal: linesCount('true'),
  linesPicked: linesCount('line.picked_quantity is not null'),
};

export const PickList = createSelectSchema(pickLists).omit({ orgId: true }).extend({
  orderNumber: z.string(),
  companyId: z.string().nullable(),
  companyName: z.string().nullable(),
  zoneId: z.string().nullable(),
  deliveryDate: z.string().nullable(),
  linesTotal: z.number(),
  linesPicked: z.number(),
});

const PickLine = createSelectSchema(pickLines)
  .omit({ orgId: true, pickListId: true })
  .extend({
    code: z.string(),
    name: z.string(),
    barcode: z.string().nullable(),
    unit: z.enum(PRODUCT_UNITS),
    packSize: z.number().nullable(),
  });

export const PickListWithLines = PickList.extend({ lines: z.array(PickLine) });

const rowsOf = (tx: Tx, where: SQL | undefined) =>
  tx
    .select(withOrder)
    .from(pickLists)
    .innerJoin(orders, eq(orders.id, pickLists.orderId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(where);

/** The gates a member keeps; a manager, or who sees orders, sees every gate's lists. */
export const keptGates = async (tx: Tx, member: Pick<PluginMember, 'userId' | 'can'>) => {
  if (member.can(PERMISSIONS.orderAccept) || member.can(PERMISSIONS.orderView)) return null;

  const kept = await tx
    .select({ branchId: places.branchId })
    .from(places)
    .where(eq(places.keeperId, member.userId));

  return kept.map((place) => place.branchId);
};

export const pickListWithLines = async (tx: Tx, id: string) => {
  const [list] = await rowsOf(tx, eq(pickLists.id, id));

  if (!list) throw new ORPCError('NOT_FOUND', { message: 'No such pick list' });

  const { orgId: _lineOrg, pickListId: _list, ...lineColumns } = getTableColumns(pickLines);

  const lines = await tx
    .select({
      ...lineColumns,
      code: products.code,
      name: products.name,
      barcode: products.barcode,
      unit: products.unit,
      packSize: products.packSize,
    })
    .from(pickLines)
    .innerJoin(products, eq(products.id, pickLines.productId))
    .where(eq(pickLines.pickListId, id))
    .orderBy(asc(pickLines.position));

  return { ...list, lines };
};

/** One pick list per gate the order's goods are at, each with its lines. */
export const makePickLists = async (
  tx: Tx,
  orgId: string,
  order: Order,
  leafOf: (line: Line) => string,
) => {
  const byGate = Map.groupBy(
    order.lines.filter((line) => line.quantity > 0),
    leafOf,
  );

  const made = await tx
    .insert(pickLists)
    .values([...byGate.keys()].map((gateBranchId) => ({ orgId, orderId: order.id, gateBranchId })))
    .returning({ id: pickLists.id, gateBranchId: pickLists.gateBranchId });

  await tx.insert(pickLines).values(
    made.flatMap((list) =>
      (byGate.get(list.gateBranchId) ?? []).map((line, position) => ({
        orgId,
        pickListId: list.id,
        orderLineId: line.id,
        position,
        productId: line.productId,
        quantity: line.quantity,
      })),
    ),
  );
};

const list = reads(PERMISSIONS.pickWork, PERMISSIONS.orderAccept, PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary:
      'List pick lists of accepted orders, the first to deliver first: a keeper’s gates, or every gate for a manager',
  })
  .input(
    z.object({
      gateBranchId: z.string().optional(),
      status: z.enum(PICK_STATUSES).optional(),
      orderId: z.string().optional(),
      mine: QueryBoolean.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(PickList), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const gates = await keptGates(tx, member);

    const mine = input.mine
      ? sql`${pickLists.gateBranchId} in (select ${places.branchId} from ${places} where ${places.keeperId} = ${member.userId})`
      : undefined;

    const rows = await rowsOf(
      tx,
      and(
        gates ? inArray(pickLists.gateBranchId, gates) : undefined,
        input.orderId ? eq(pickLists.orderId, input.orderId) : eq(orders.status, 'accepted'),
        input.gateBranchId ? eq(pickLists.gateBranchId, input.gateBranchId) : undefined,
        input.status ? eq(pickLists.status, input.status) : undefined,
        mine,
      ),
    )
      .orderBy(
        sql`${orders.deliveryDate} asc nulls last`,
        asc(pickLists.createdAt),
        asc(pickLists.id),
      )
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.pickWork, PERMISSIONS.orderAccept, PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'Get one pick list with its lines and their products' })
  .input(z.object({ id: z.string() }))
  .output(PickListWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    const found = await pickListWithLines(tx, input.id);
    const gates = await keptGates(tx, member);

    if (gates && !gates.includes(found.gateBranchId))
      throw new ORPCError('FORBIDDEN', { message: 'Only the gate’s keeper sees its lists' });

    return found;
  });

export const pickListProcedures = { list, get };
