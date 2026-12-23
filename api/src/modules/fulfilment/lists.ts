import { QueryBoolean } from '@erxes/core-contract';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  gates,
  ORDER_STATUSES,
  orderLines,
  orders,
  PICK_STATUSES,
  pickLines,
  pickLists,
  places,
} from '#/db/schema.ts';
import { reachOf, withinReach } from '#/modules/places/access.ts';
import type { orderWithLines } from '#/modules/selling/rows.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const { orgId: _orgId, gateBranchId: _retired, ...listColumns } = getTableColumns(pickLists);

const linesCount = (where: string) =>
  sql`(select count(*) from ${pickLines} line where line.pick_list_id = ${pickLists}.id and ${sql.raw(where)})`.mapWith(
    Number,
  );

const withOrder = {
  ...listColumns,
  warehouseBranchId: orders.branchId,
  gateName: gates.name,
  orderNumber: orders.number,
  orderStatus: orders.status,
  companyId: orders.companyId,
  companyName: companies.primaryName,
  zoneId: orders.zoneId,
  deliveryDate: orders.deliveryDate,
  linesTotal: linesCount('true'),
  linesPicked: linesCount('line.picked_quantity is not null'),
};

const PickList = createSelectSchema(pickLists)
  .omit({ orgId: true, gateBranchId: true })
  .extend({
    warehouseBranchId: z.string(),
    gateName: z.string().nullable(),
    orderNumber: z.string(),
    /** Past `accepted` the order has left and its list stays as it is. */
    orderStatus: z.enum(ORDER_STATUSES),
    companyId: z.string().nullable(),
    companyName: z.string().nullable(),
    zoneId: z.string().nullable(),
    deliveryDate: z.string().nullable(),
    linesTotal: z.number(),
    linesPicked: z.number(),
  });

const PickLine = createSelectSchema(pickLines)
  .omit({ orgId: true, pickListId: true })
  .extend(
    createSelectSchema(orderLines).pick({
      code: true,
      name: true,
      barcode: true,
      unit: true,
      packSize: true,
    }).shape,
  );

export const PickListWithLines = PickList.extend({ lines: z.array(PickLine) });

const rowsOf = (tx: Tx, where: SQL | undefined) =>
  tx
    .select(withOrder)
    .from(pickLists)
    .innerJoin(orders, eq(orders.id, pickLists.orderId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .leftJoin(gates, eq(gates.id, pickLists.gateId))
    .where(where);

type Worker = Pick<PluginMember, 'orgId' | 'userId' | 'can'>;

/**
 * The lists a member picks: a manager, or who sees orders, every list of the places they work
 * at; a keeper the lists of the gates they keep, and the general lists of the warehouses whose
 * keeper they are.
 */
const listsWorkedBy = async (tx: Tx, member: Worker): Promise<SQL | undefined> => {
  if (member.can(PERMISSIONS.orderAccept) || member.can(PERMISSIONS.orderView))
    return withinReach(await reachOf(member), orders.branchId);

  const kept = await tx
    .select({ id: gates.id })
    .from(gates)
    .where(eq(gates.keeperId, member.userId));

  const warehouses = await tx
    .select({ branchId: places.branchId })
    .from(places)
    .where(eq(places.keeperId, member.userId));

  return or(
    inArray(
      pickLists.gateId,
      kept.map((gate) => gate.id),
    ),
    and(
      isNull(pickLists.gateId),
      inArray(
        orders.branchId,
        warehouses.map((place) => place.branchId),
      ),
    ),
  );
};

/** Whether the member picks one of an order's lists. */
export const picksOrder = async (tx: Tx, member: Worker, orderId: string) => {
  const [found] = await rowsOf(
    tx,
    and(eq(pickLists.orderId, orderId), await listsWorkedBy(tx, member)),
  ).limit(1);

  return found !== undefined;
};

/** Refuses a member who does not pick this list. */
export const checkWorks = async (tx: Tx, member: Worker, id: string) => {
  const [found] = await rowsOf(tx, and(eq(pickLists.id, id), await listsWorkedBy(tx, member)));

  if (!found)
    throw new ORPCError('FORBIDDEN', { message: 'Only the gate’s keeper works its lists' });
};

export const pickListWithLines = async (tx: Tx, id: string) => {
  const [list] = await rowsOf(tx, eq(pickLists.id, id));

  if (!list) throw new ORPCError('NOT_FOUND', { message: 'No such pick list' });

  const { orgId: _lineOrg, pickListId: _list, ...lineColumns } = getTableColumns(pickLines);

  const lines = await tx
    .select({
      ...lineColumns,
      code: orderLines.code,
      name: orderLines.name,
      barcode: orderLines.barcode,
      unit: orderLines.unit,
      packSize: orderLines.packSize,
    })
    .from(pickLines)
    .innerJoin(orderLines, eq(orderLines.id, pickLines.orderLineId))
    .where(eq(pickLines.pickListId, id))
    .orderBy(asc(pickLines.position));

  return { ...list, lines };
};

/**
 * One pick list per gate the order's goods are at now, kept as it is, and one general list for
 * goods at no gate; a warehouse without gates picks everything on its general list.
 */
export const makePickLists = async (tx: Tx, orgId: string, order: Order) => {
  const byGate = Map.groupBy(
    order.lines.filter((line) => line.quantity > 0),
    (line) => line.gateId,
  );

  const made = await tx
    .insert(pickLists)
    .values([...byGate.keys()].map((gateId) => ({ orgId, orderId: order.id, gateId })))
    .returning({ id: pickLists.id, gateId: pickLists.gateId });

  await tx.insert(pickLines).values(
    made.flatMap((list) =>
      (byGate.get(list.gateId) ?? []).map((line, position) => ({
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
      'List pick lists of accepted orders, the first to deliver first: a keeper’s gates and general lists, or every list of a manager’s places. `general` keeps to the goods at no gate',
  })
  .input(
    z.object({
      warehouseBranchId: z.string().optional(),
      gateId: z.string().optional(),
      general: QueryBoolean.optional(),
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

    const mine = input.mine
      ? or(
          sql`${pickLists.gateId} in (select ${gates.id} from ${gates} where ${gates.keeperId} = ${member.userId})`,
          and(
            isNull(pickLists.gateId),
            sql`${orders.branchId} in (select ${places.branchId} from ${places} where ${places.keeperId} = ${member.userId})`,
          ),
        )
      : undefined;

    const rows = await rowsOf(
      tx,
      and(
        await listsWorkedBy(tx, member),
        input.orderId ? eq(pickLists.orderId, input.orderId) : eq(orders.status, 'accepted'),
        input.warehouseBranchId ? eq(orders.branchId, input.warehouseBranchId) : undefined,
        input.gateId ? eq(pickLists.gateId, input.gateId) : undefined,
        input.general ? isNull(pickLists.gateId) : undefined,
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

    await checkWorks(tx, member, input.id);

    return found;
  });

export const pickListProcedures = { list, get };
