import { QueryBoolean } from '@erxes/core-contract';
import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, getTableColumns, isNotNull, isNull, not, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  coupons,
  ORDER_KINDS,
  ORDER_STATUSES,
  orderLines,
  orders,
  pickLines,
  pickLists,
  productPlaces,
  products,
} from '#/db/schema.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { drivesOrder, onOpenTrip } from '#/modules/trips/stops.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { deliveryOf, type OrderKind } from './delivery.ts';
import { Order, OrderFields, OrderInput, OrderWithLines } from './schemas.ts';
import { syncOrder } from './sync.ts';
import { totalsOf } from './totals.ts';

const { orgId: _orgId, confirmedAt: _retired, ...columns } = getTableColumns(orders);

const { orgId: _lineOrg, orderId: _orderId, ...lineColumns } = getTableColumns(orderLines);

const orderRows = (tx: Tx) =>
  tx
    .select({ ...columns, companyName: companies.primaryName })
    .from(orders)
    .leftJoin(companies, eq(companies.id, orders.companyId));

/** Where a line's goods leave from: its pick list's gate, else its product's, else the place. */
const lineGate = (branchId: string) =>
  sql<string>`coalesce(
    (select ${pickLists.gateBranchId} from ${pickLines} join ${pickLists} on ${pickLists.id} = ${pickLines.pickListId} where ${pickLines.orderLineId} = ${orderLines.id} limit 1),
    (select ${productPlaces.gateBranchId} from ${productPlaces} where ${productPlaces.warehouseBranchId} = ${branchId} and ${productPlaces.productId} = ${orderLines.productId}),
    ${branchId})`;

const linesOf = (tx: Tx, order: { id: string; branchId: string }) =>
  tx
    .select({
      ...lineColumns,
      gateBranchId: lineGate(order.branchId),
      code: products.code,
      name: products.name,
      unit: products.unit,
      packSize: products.packSize,
      weightGrams: products.weightGrams,
    })
    .from(orderLines)
    .innerJoin(products, eq(products.id, orderLines.productId))
    .where(eq(orderLines.orderId, order.id))
    .orderBy(asc(orderLines.position));

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: orders.status },
  'subject.branchId': { type: 'select', expr: orders.branchId },
  'subject.zoneId': { type: 'select', expr: orders.zoneId },
  'subject.payment': { type: 'select', expr: orders.payment },
  'subject.customerId': { type: 'customer', expr: orders.customerId },
  'subject.companyId': { type: 'company', expr: orders.companyId },
  'subject.billType': { type: 'select', expr: orders.billType },
  'subject.createdBy': { type: 'member', expr: orders.createdBy },
  'subject.total': { type: 'number', expr: orders.total },
  'subject.deliveryDate': { type: 'date', expr: orders.deliveryDate },
  'subject.shippedAt': { type: 'date', expr: orders.shippedAt },
  'subject.deliveredAt': { type: 'date', expr: orders.deliveredAt },
  'subject.createdAt': { type: 'date', expr: orders.createdAt },
} satisfies FilterFields;

export const orderErrors = {
  NOT_DRAFT: { status: 409, message: 'Only a draft order changes or is deleted' },
  WRONG_STATUS: { status: 409, message: 'The order is past this step' },
};

const SERIES = {
  pos: 'pos_order',
  rep: 'rep_order',
  portal: 'portal_order',
  transfer: 'transfer_order',
} as const satisfies Record<OrderKind, string>;

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such order' });

/** Selling takes `orderSell`; asking a warehouse for goods takes `stockManage`. */
const mayWork = (member: Pick<PluginMember, 'can'>, kind: OrderKind) => {
  const action = kind === 'transfer' ? PERMISSIONS.stockManage : PERMISSIONS.orderSell;

  if (!member.can(action))
    throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
};

const readyIs = (ready: boolean | undefined) => {
  if (ready === undefined) return undefined;

  return ready
    ? and(eq(orders.status, 'accepted'), isNotNull(orders.readyAt))
    : isNull(orders.readyAt);
};

const onTripIs = (onTrip: boolean | undefined) => {
  if (onTrip === undefined) return undefined;

  return onTrip ? onOpenTrip(orders.id) : not(onOpenTrip(orders.id));
};

export const orderWithLines = async (tx: Tx, id: string) => {
  const [order] = await orderRows(tx).where(eq(orders.id, id));

  if (!order) throw notFound();

  const lines = await linesOf(tx, order);

  const [coupon] = order.couponId
    ? await tx.select({ code: coupons.code }).from(coupons).where(eq(coupons.id, order.couponId))
    : [];

  return { ...order, couponCode: coupon?.code ?? null, lines };
};

export const lockedOrder = async (tx: Tx, id: string) => {
  const [order] = await tx
    .select({ status: orders.status, kind: orders.kind, createdBy: orders.createdBy })
    .from(orders)
    .where(eq(orders.id, id))
    .for('update');

  if (!order) throw notFound();

  return order;
};

const writeLines = async (
  tx: Tx,
  orgId: string,
  orderId: string,
  lines: Awaited<ReturnType<typeof totalsOf>>['lines'],
) => {
  await tx.delete(orderLines).where(eq(orderLines.orderId, orderId));
  await tx.insert(orderLines).values(
    lines.map(({ productId, quantity, unitPrice, discount, amount, position }) => ({
      orgId,
      orderId,
      position,
      productId,
      quantity,
      requestedQuantity: quantity,
      unitPrice,
      discount,
      amount,
    })),
  );
};

const fill = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'can'>,
  { orderId, kind }: { orderId: string; kind: OrderKind },
  input: OrderFields,
) => {
  const delivery = await deliveryOf(tx, kind, input);
  const totals = await totalsOf(tx, member, { orderId, kind }, input);

  await tx
    .update(orders)
    .set({ ...totals.order, ...delivery })
    .where(eq(orders.id, orderId));
  await writeLines(tx, member.orgId, orderId, totals.lines);

  const order = await orderWithLines(tx, orderId);

  await syncOrder(tx, member.orgId, order);

  return order;
};

/** The order a member already sent with this client key, if any. */
const sentBefore = async (tx: Tx, userId: string, clientKey: string | null) => {
  if (!clientKey) return null;

  const [sent] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.createdBy, userId), eq(orders.clientKey, clientKey)));

  return sent ? orderWithLines(tx, sent.id) : null;
};

export const createDraft = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId' | 'can'>,
  { kind, ...input }: OrderFields & { kind: OrderKind },
  clientKey: string | null = null,
) => {
  const number = await nextNumber(tx, member.orgId, SERIES[kind]);

  const [created] = await tx
    .insert(orders)
    .values({
      orgId: member.orgId,
      number,
      kind,
      branchId: input.branchId,
      clientKey,
      createdBy: member.userId,
    })
    .onConflictDoNothing({ target: [orders.orgId, orders.createdBy, orders.clientKey] })
    .returning({ id: orders.id });

  if (created) return fill(tx, member, { orderId: created.id, kind }, input);

  const sent = await sentBefore(tx, member.userId, clientKey);

  if (!sent) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return sent;
};

const Day = z.iso.date();

const list = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'List orders, the newest first' })
  .input(
    z.object({
      kind: z.enum(ORDER_KINDS).optional(),
      status: z.enum(ORDER_STATUSES).optional(),
      branchId: z.string().optional(),
      companyId: z.string().optional(),
      ready: QueryBoolean.optional(),
      onTrip: QueryBoolean.optional(),
      deliveryDate: Day.optional(),
      mine: QueryBoolean.optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(Order), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;

    const rows = await orderRows(tx)
      .where(
        and(
          input.kind ? eq(orders.kind, input.kind) : undefined,
          input.status ? eq(orders.status, input.status) : undefined,
          input.branchId ? eq(orders.branchId, input.branchId) : undefined,
          input.companyId ? eq(orders.companyId, input.companyId) : undefined,
          input.deliveryDate ? eq(orders.deliveryDate, input.deliveryDate) : undefined,
          input.mine ? eq(orders.createdBy, member.userId) : undefined,
          readyIs(input.ready),
          onTripIs(input.onTrip),
          numberOrNoteMatch(orders.number, orders.note, input.search),
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

const get = reads(PERMISSIONS.orderView, PERMISSIONS.tripDrive)
  .route({
    method: 'GET',
    summary:
      'Get one order with its lines, their gates and products. A driver gets the orders on their trips',
  })
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    if (!member.can(PERMISSIONS.orderView) && !(await drivesOrder(tx, input.id, member.userId)))
      throw new ORPCError('FORBIDDEN', { message: 'A driver sees the orders on their trips' });

    return orderWithLines(tx, input.id);
  });

const create = writes(PERMISSIONS.orderSell, PERMISSIONS.stockManage)
  .route({
    summary:
      'Start a draft order; it holds its goods at their gates. A transfer asks a warehouse for goods. Sent again with the same clientKey, it answers the order it made',
  })
  .input(OrderInput)
  .output(OrderWithLines)
  .handler(async ({ input: { clientKey = null, ...input }, context: { tx, member } }) => {
    mayWork(member, input.kind);

    return (
      (await sentBefore(tx, member.userId, clientKey)) ?? createDraft(tx, member, input, clientKey)
    );
  });

const update = writes(PERMISSIONS.orderSell, PERMISSIONS.stockManage)
  .route({ summary: 'Change a draft order and price its lines again' })
  .errors(orderErrors)
  .input(OrderFields.extend({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    const { status, kind } = await lockedOrder(tx, id);

    mayWork(member, kind);

    if (status !== 'draft') throw errors.NOT_DRAFT();

    return fill(tx, member, { orderId: id, kind }, input);
  });

const remove = writes(PERMISSIONS.orderSell, PERMISSIONS.stockManage)
  .route({ summary: 'Delete a draft order; its goods are free again' })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { status, kind } = await lockedOrder(tx, input.id);

    mayWork(member, kind);

    if (status !== 'draft') throw errors.NOT_DRAFT();

    const order = await orderWithLines(tx, input.id);

    await syncOrder(tx, member.orgId, { ...order, status: 'cancelled' });
    await tx.delete(orders).where(eq(orders.id, input.id));

    return { id: input.id };
  });

export const sellingOrderProcedures = { list, get, create, update, remove };
