import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, asc, count, desc, eq, getTableColumns } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { coupons, ORDER_KINDS, ORDER_STATUSES, orderLines, orders } from '#/db/schema.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { Order, OrderFields, OrderInput, OrderWithLines } from './schemas.ts';
import { syncOrder } from './sync.ts';
import { totalsOf } from './totals.ts';

const { orgId: _orgId, ...columns } = getTableColumns(orders);

const { orgId: _lineOrg, orderId: _orderId, ...lineColumns } = getTableColumns(orderLines);

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: orders.status },
  'subject.branchId': { type: 'select', expr: orders.branchId },
  'subject.customerId': { type: 'customer', expr: orders.customerId },
  'subject.companyId': { type: 'company', expr: orders.companyId },
  'subject.billType': { type: 'select', expr: orders.billType },
  'subject.createdBy': { type: 'member', expr: orders.createdBy },
  'subject.total': { type: 'number', expr: orders.total },
  'subject.paidAt': { type: 'date', expr: orders.paidAt },
  'subject.createdAt': { type: 'date', expr: orders.createdAt },
} satisfies FilterFields;

export const orderErrors = {
  NOT_DRAFT: { status: 409, message: 'Only a draft order changes or is deleted' },
  WRONG_STATUS: { status: 409, message: 'The order is past this step' },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such order' });

export const orderWithLines = async (tx: Tx, id: string) => {
  const [order] = await tx.select(columns).from(orders).where(eq(orders.id, id));

  if (!order) throw notFound();

  const lines = await tx
    .select(lineColumns)
    .from(orderLines)
    .where(eq(orderLines.orderId, id))
    .orderBy(asc(orderLines.position));

  const [coupon] = order.couponId
    ? await tx.select({ code: coupons.code }).from(coupons).where(eq(coupons.id, order.couponId))
    : [];

  return { ...order, couponCode: coupon?.code ?? null, lines };
};

export const lockedOrder = async (tx: Tx, id: string) => {
  const [order] = await tx
    .select({ status: orders.status, kind: orders.kind })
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
      unitPrice,
      discount,
      amount,
    })),
  );
};

export const createDraft = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId' | 'can'>,
  { kind, ...input }: OrderInput,
) => {
  const number = await nextNumber(tx, member.orgId, kind === 'pos' ? 'pos_order' : 'rep_order');

  const [created] = await tx
    .insert(orders)
    .values({
      orgId: member.orgId,
      number,
      kind,
      branchId: input.branchId,
      createdBy: member.userId,
    })
    .returning({ id: orders.id });

  if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

  const totals = await totalsOf(tx, member, created.id, input);

  await tx.update(orders).set(totals.order).where(eq(orders.id, created.id));
  await writeLines(tx, member.orgId, created.id, totals.lines);

  const order = await orderWithLines(tx, created.id);

  await syncOrder(tx, member.orgId, order);

  return order;
};

const list = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'List orders, the newest first' })
  .input(
    z.object({
      kind: z.enum(ORDER_KINDS).optional(),
      status: z.enum(ORDER_STATUSES).optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Order))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      input.kind ? eq(orders.kind, input.kind) : undefined,
      input.status ? eq(orders.status, input.status) : undefined,
      numberOrNoteMatch(orders.number, orders.note, input.search),
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
    );

    const rows = await tx
      .select(columns)
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(orders).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const get = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'Get one order with its lines' })
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx } }) => orderWithLines(tx, input.id));

const create = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Start a draft order; it holds its goods' })
  .input(OrderInput)
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member } }) => createDraft(tx, member, input));

const update = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Change a draft order and reprice its lines' })
  .errors(orderErrors)
  .input(OrderFields.extend({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    if ((await lockedOrder(tx, id)).status !== 'draft') throw errors.NOT_DRAFT();

    const totals = await totalsOf(tx, member, id, input);

    await tx.update(orders).set(totals.order).where(eq(orders.id, id));
    await writeLines(tx, member.orgId, id, totals.lines);

    const order = await orderWithLines(tx, id);

    await syncOrder(tx, member.orgId, order);

    return order;
  });

const remove = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Delete a draft order; its goods are free again' })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'draft') throw errors.NOT_DRAFT();

    const order = await orderWithLines(tx, input.id);

    await syncOrder(tx, member.orgId, { ...order, status: 'cancelled' });
    await tx.delete(orders).where(eq(orders.id, input.id));

    return { id: input.id };
  });

export const sellingOrderProcedures = { list, get, create, update, remove };
