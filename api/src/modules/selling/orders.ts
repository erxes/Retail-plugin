import { QueryBoolean } from '@erxes/core-contract';
import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, isNotNull, isNull, not, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { ORDER_KINDS, ORDER_STATUSES, orderLines, orders } from '#/db/schema.ts';
import { checkReach, reachOf, withinReach } from '#/modules/places/access.ts';
import { sellingPlaceOf, warehouseOf } from '#/modules/places/places.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { drivesOrder, onOpenTrip } from '#/modules/trips/stops.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { deliveryOf, type OrderKind } from './delivery.ts';
import { lockedOrder, ORDER_STEP, orderRows, orderWithLines } from './rows.ts';
import { Order, OrderFields, OrderInput, OrderWithLines } from './schemas.ts';
import { syncOrder } from './sync.ts';
import { totalsOf } from './totals.ts';

const FILTER_FIELDS = {
  'subject.kind': { type: 'select', expr: orders.kind },
  'subject.step': { type: 'select', expr: ORDER_STEP },
  'subject.status': { type: 'select', expr: orders.status },
  'subject.branchId': { type: 'select', expr: orders.branchId },
  'subject.toBranchId': { type: 'select', expr: orders.toBranchId },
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

/** Selling takes `orderSell`; asking a warehouse for goods takes `stockManage`. */
const mayWork = (member: Pick<PluginMember, 'can'>, kind: OrderKind) => {
  const action = kind === 'transfer' ? PERMISSIONS.stockManage : PERMISSIONS.orderSell;

  if (!member.can(action))
    throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
};

/** Refuses a member who works at neither place of the order. */
export const checkReachOf = async (
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  order: { branchId: string; toBranchId: string | null },
) => {
  const reach = await reachOf(member);

  if (
    reach !== null &&
    !reach.has(order.branchId) &&
    !(order.toBranchId !== null && reach.has(order.toBranchId))
  )
    throw new ORPCError('FORBIDDEN', { message: 'You do not work at this place' });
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

const writeLines = async (
  tx: Tx,
  orgId: string,
  orderId: string,
  lines: Awaited<ReturnType<typeof totalsOf>>['lines'],
) => {
  await tx.delete(orderLines).where(eq(orderLines.orderId, orderId));
  await tx.insert(orderLines).values(
    lines.map(({ quantity, ...line }) => ({
      ...line,
      orgId,
      orderId,
      quantity,
      requestedQuantity: quantity,
    })),
  );
};

/**
 * The places an order works between, as their departments stand now: kept on the order. A sale
 * leaves a warehouse or store the member works at; a transfer asks any warehouse for goods for a
 * place the member works at, and sees nothing more of that warehouse.
 */
const placesOf = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  kind: OrderKind,
  input: Pick<OrderFields, 'branchId' | 'toBranchId'>,
) => {
  if (kind === 'transfer') {
    const source = await warehouseOf(tx, input.branchId).catch(() => {
      throw new ORPCError('BAD_REQUEST', { message: 'A transfer asks a warehouse for goods' });
    });

    const destination = input.toBranchId ? await sellingPlaceOf(tx, input.toBranchId) : null;

    await checkReach(member, input.toBranchId);

    return {
      departmentId: source.departmentId,
      toDepartmentId: destination?.departmentId ?? null,
    };
  }

  const place = await sellingPlaceOf(tx, input.branchId);

  await checkReach(member, input.branchId);

  return { departmentId: place.departmentId, toDepartmentId: null };
};

const fill = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId' | 'can'>,
  { orderId, kind }: { orderId: string; kind: OrderKind },
  input: OrderFields,
) => {
  const delivery = await deliveryOf(tx, kind, input);
  const departments = await placesOf(tx, member, kind, input);
  const totals = await totalsOf(tx, member, { orderId, kind }, input);

  await tx
    .update(orders)
    .set({ ...totals.order, ...delivery, ...departments })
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
  .route({
    method: 'GET',
    summary:
      'List the orders of the places the member works at, the newest first; `at` keeps to the orders leaving from a place or coming to it',
  })
  .input(
    z.object({
      kind: z.enum(ORDER_KINDS).optional(),
      at: z.string().optional(),
      status: z.enum(ORDER_STATUSES).optional(),
      branchId: z.string().optional(),
      toBranchId: z.string().optional(),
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
    const reach = await reachOf(member);

    const rows = await orderRows(tx)
      .where(
        and(
          withinReach(reach, orders.branchId, orders.toBranchId),
          input.kind ? eq(orders.kind, input.kind) : undefined,
          input.at ? or(eq(orders.branchId, input.at), eq(orders.toBranchId, input.at)) : undefined,
          input.status ? eq(orders.status, input.status) : undefined,
          input.branchId ? eq(orders.branchId, input.branchId) : undefined,
          input.toBranchId ? eq(orders.toBranchId, input.toBranchId) : undefined,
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
    if (await drivesOrder(tx, input.id, member.userId)) return orderWithLines(tx, input.id);

    if (!member.can(PERMISSIONS.orderView))
      throw new ORPCError('FORBIDDEN', { message: 'A driver sees the orders on their trips' });

    const order = await orderWithLines(tx, input.id);

    await checkReachOf(member, order);

    return order;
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
    const locked = await lockedOrder(tx, id);

    mayWork(member, locked.kind);
    await checkReachOf(member, locked);

    if (locked.status !== 'draft') throw errors.NOT_DRAFT();

    return fill(tx, member, { orderId: id, kind: locked.kind }, input);
  });

const remove = writes(PERMISSIONS.orderSell, PERMISSIONS.stockManage)
  .route({ summary: 'Delete a draft order; its goods are free again' })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const locked = await lockedOrder(tx, input.id);

    mayWork(member, locked.kind);
    await checkReachOf(member, locked);

    if (locked.status !== 'draft') throw errors.NOT_DRAFT();

    const order = await orderWithLines(tx, input.id);

    await syncOrder(tx, member.orgId, { ...order, status: 'cancelled' });
    await tx.delete(orders).where(eq(orders.id, input.id));

    return { id: input.id };
  });

export const sellingOrderProcedures = { list, get, create, update, remove };
