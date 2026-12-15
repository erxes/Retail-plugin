import type { PluginMember } from '@erxes/plugin-sdk';
import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, count, desc, eq, getTableColumns, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { orders, REFUND_METHODS, RETURN_STATUSES, returnLines, returns } from '#/db/schema.ts';
import { lockedOrder, orderWithLines } from '#/modules/selling/orders.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { Return, ReturnableLine, ReturnFields, ReturnInput, ReturnWithLines } from './schemas.ts';

const { orgId: _orgId, ...columns } = getTableColumns(returns);

const { orgId: _lineOrg, returnId: _returnId, ...lineColumns } = getTableColumns(returnLines);

const linesSum = (column: typeof returnLines.amount | typeof returnLines.quantity) =>
  sql`(select coalesce(sum(${column}), 0) from ${returnLines} where ${returnLines.returnId} = ${returns.id})`.mapWith(
    Number,
  );

const selection = {
  ...columns,
  amount: linesSum(returnLines.amount),
  quantity: linesSum(returnLines.quantity),
  orderNumber: orders.number,
  branchId: orders.branchId,
  customerId: orders.customerId,
  companyId: orders.companyId,
};

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: returns.status },
  'subject.refundMethod': { type: 'select', expr: returns.refundMethod },
  'subject.branchId': { type: 'select', expr: orders.branchId },
  'subject.customerId': { type: 'customer', expr: orders.customerId },
  'subject.companyId': { type: 'company', expr: orders.companyId },
  'subject.createdBy': { type: 'member', expr: returns.createdBy },
  'subject.createdAt': { type: 'date', expr: returns.createdAt },
  'subject.receivedAt': { type: 'date', expr: returns.receivedAt },
} satisfies FilterFields;

export const returnErrors = {
  NOT_REQUESTED: { status: 409, message: 'Only a requested return changes or is deleted' },
  NOT_DELIVERED: { status: 409, message: 'Only goods of a delivered sale come back' },
  NOT_ON_ORDER: { status: 400, message: 'A line is not on the order' },
  TOO_MANY: {
    status: 409,
    message: 'More than the order has left to return',
    data: z.object({ orderLineIds: z.array(z.string()) }),
  },
  NO_CREDIT: { status: 400, message: 'Only an order bought on credit refunds to credit' },
  CREDIT_EXCEEDED: {
    status: 409,
    message:
      'More than the order bought on credit goes back to credit; refund the rest another way',
  },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such return' });

export const returnWithLines = async (tx: Tx, id: string) => {
  const [found] = await tx
    .select(selection)
    .from(returns)
    .innerJoin(orders, eq(orders.id, returns.orderId))
    .where(eq(returns.id, id));

  if (!found) throw notFound();

  const lines = await tx
    .select(lineColumns)
    .from(returnLines)
    .where(eq(returnLines.returnId, id))
    .orderBy(asc(returnLines.position));

  return { ...found, lines };
};

export const lockedReturn = async (tx: Tx, id: string) => {
  const [found] = await tx
    .select({ status: returns.status, orderId: returns.orderId })
    .from(returns)
    .where(eq(returns.id, id))
    .for('update');

  if (!found) throw notFound();

  return found;
};

type Order = Awaited<ReturnType<typeof orderWithLines>>;

export const lineRefunds = (order: Pick<Order, 'subtotal' | 'total' | 'lines'>) => {
  let amountSoFar = 0;
  let refundSoFar = 0;

  return new Map(
    order.lines.map((line) => {
      amountSoFar += line.amount;

      const upTo =
        order.subtotal > 0 ? Math.round((amountSoFar * order.total) / order.subtotal) : 0;

      const refund = upTo - refundSoFar;

      refundSoFar = upTo;

      return [line.id, refund];
    }),
  );
};

const returnableOf = async (tx: Tx, order: Order, exceptReturnId?: string) => {
  const rows = await tx
    .select({
      orderLineId: returnLines.orderLineId,
      quantity: sql`sum(${returnLines.quantity})`.mapWith(Number),
      amount: sql`sum(${returnLines.amount})`.mapWith(Number),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(
      and(
        eq(returns.orderId, order.id),
        ne(returns.status, 'rejected'),
        exceptReturnId ? ne(returns.id, exceptReturnId) : undefined,
      ),
    )
    .groupBy(returnLines.orderLineId);

  const returned = new Map(rows.map((row) => [row.orderLineId, row]));
  const refunds = lineRefunds(order);

  return order.lines.map((line) => ({
    orderLineId: line.id,
    productId: line.productId,
    quantity: line.quantity,
    returned: returned.get(line.id)?.quantity ?? 0,
    refunded: returned.get(line.id)?.amount ?? 0,
    refund: refunds.get(line.id) ?? 0,
  }));
};

const leftOf = (line: { quantity: number; returned: number }) =>
  Math.round((line.quantity - line.returned) * 1000) / 1000;

const creditRefunded = async (tx: Tx, orderId: string, exceptReturnId?: string) => {
  const [row] = await tx
    .select({ amount: sql`coalesce(sum(${returnLines.amount}), 0)`.mapWith(Number) })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(
      and(
        eq(returns.orderId, orderId),
        eq(returns.refundMethod, 'credit'),
        ne(returns.status, 'rejected'),
        exceptReturnId ? ne(returns.id, exceptReturnId) : undefined,
      ),
    );

  return row?.amount ?? 0;
};

const pricedLines = async (tx: Tx, order: Order, input: ReturnFields, exceptReturnId?: string) => {
  if (order.status !== 'delivered' || order.kind === 'transfer')
    throw new ORPCError('NOT_DELIVERED', returnErrors.NOT_DELIVERED);

  if (input.refundMethod === 'credit' && (!order.companyId || order.creditAmount === 0))
    throw new ORPCError('NO_CREDIT', returnErrors.NO_CREDIT);

  const returnable = new Map(
    (await returnableOf(tx, order, exceptReturnId)).map((line) => [line.orderLineId, line]),
  );

  const tooMany = input.lines.filter((line) => {
    const ordered = returnable.get(line.orderLineId);

    return ordered !== undefined && line.quantity > leftOf(ordered);
  });

  if (tooMany.length > 0)
    throw new ORPCError('TOO_MANY', {
      ...returnErrors.TOO_MANY,
      data: { orderLineIds: tooMany.map((line) => line.orderLineId) },
    });

  const lines = input.lines.map((line, position) => {
    const ordered = returnable.get(line.orderLineId);

    if (!ordered) throw new ORPCError('NOT_ON_ORDER', returnErrors.NOT_ON_ORDER);

    const last = line.quantity === leftOf(ordered);

    return {
      position,
      orderLineId: line.orderLineId,
      productId: ordered.productId,
      quantity: line.quantity,
      reason: line.reason,
      restock: line.restock ?? (line.reason !== 'damaged' && line.reason !== 'expired'),
      amount: last
        ? ordered.refund - ordered.refunded
        : Math.round((ordered.refund * line.quantity) / ordered.quantity),
    };
  });

  if (input.refundMethod === 'credit') {
    const toCredit = lines.reduce((sum, line) => sum + line.amount, 0);

    if (toCredit + (await creditRefunded(tx, order.id, exceptReturnId)) > order.creditAmount)
      throw new ORPCError('CREDIT_EXCEEDED', returnErrors.CREDIT_EXCEEDED);
  }

  return lines;
};

const writeLines = async (
  tx: Tx,
  orgId: string,
  returnId: string,
  lines: Awaited<ReturnType<typeof pricedLines>>,
) => {
  await tx.delete(returnLines).where(eq(returnLines.returnId, returnId));
  await tx.insert(returnLines).values(lines.map((line) => ({ ...line, orgId, returnId })));
};

const list = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'List returns, the newest first' })
  .input(
    z.object({
      status: z.enum(RETURN_STATUSES).optional(),
      refundMethod: z.enum(REFUND_METHODS).optional(),
      orderId: z.string().optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Return))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      input.status ? eq(returns.status, input.status) : undefined,
      input.refundMethod ? eq(returns.refundMethod, input.refundMethod) : undefined,
      input.orderId ? eq(returns.orderId, input.orderId) : undefined,
      numberOrNoteMatch(returns.number, returns.note, input.search),
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
    );

    const rows = await tx
      .select(selection)
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(where)
      .orderBy(desc(returns.createdAt), desc(returns.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx
      .select({ value: count() })
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const get = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'Get one return with its lines' })
  .input(z.object({ id: z.string() }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx } }) => returnWithLines(tx, input.id));

const returnable = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: "An order's lines, with how much of each is already returned" })
  .input(z.object({ orderId: z.string(), exceptReturnId: z.string().optional() }))
  .output(z.array(ReturnableLine))
  .handler(async ({ input, context: { tx } }) => {
    const order = await orderWithLines(tx, input.orderId);
    const lines = await returnableOf(tx, order, input.exceptReturnId);

    return lines.map(({ orderLineId, productId, quantity, returned, refund }) => ({
      orderLineId,
      productId,
      quantity,
      returned,
      unitRefund: quantity > 0 ? refund / quantity : 0,
    }));
  });

export const createReturn = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  { orderId, ...fields }: ReturnInput,
) => {
  await lockedOrder(tx, orderId);

  const lines = await pricedLines(tx, await orderWithLines(tx, orderId), fields);
  const number = await nextNumber(tx, member.orgId, 'return');

  const [created] = await tx
    .insert(returns)
    .values({
      refundMethod: fields.refundMethod,
      note: fields.note,
      orderId,
      number,
      orgId: member.orgId,
      createdBy: member.userId,
    })
    .returning({ id: returns.id });

  if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

  await writeLines(tx, member.orgId, created.id, lines);

  return returnWithLines(tx, created.id);
};

const create = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Ask to return goods of a delivered order' })
  .errors(returnErrors)
  .input(ReturnInput)
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member } }) => createReturn(tx, member, input));

const update = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Change a requested return and replace its lines' })
  .errors(returnErrors)
  .input(ReturnFields.extend({ id: z.string() }))
  .output(ReturnWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    const { status, orderId } = await lockedReturn(tx, id);

    if (status !== 'requested') throw errors.NOT_REQUESTED();

    await lockedOrder(tx, orderId);

    const lines = await pricedLines(tx, await orderWithLines(tx, orderId), input, id);

    await tx
      .update(returns)
      .set({ refundMethod: input.refundMethod, note: input.note })
      .where(eq(returns.id, id));
    await writeLines(tx, member.orgId, id, lines);

    return returnWithLines(tx, id);
  });

const remove = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Delete a requested return' })
  .errors(returnErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await lockedReturn(tx, input.id)).status !== 'requested') throw errors.NOT_REQUESTED();

    await tx.delete(returns).where(eq(returns.id, input.id));

    return { id: input.id };
  });

export const returnProcedures = { list, get, returnable, create, update, remove };
