import type { PluginMember } from '@erxes/plugin-sdk';
import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { purchaseOrderLines, purchaseOrders, purchaseRejections } from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { activeProducts } from '#/modules/products/products.ts';
import { reads, writes } from '#/orpc.ts';
import { nextNumber, numberOrNoteMatch } from '#/modules/stock/numbers.ts';
import { documentsOf } from '#/modules/stock/referenced.ts';
import { OrderInput, PurchaseOrder, PurchaseOrderWithLines } from './schemas.ts';

const { orgId: _orderOrg, ...columns } = getTableColumns(purchaseOrders);

const {
  orgId: _lineOrg,
  rejectReason: _rejectReason,
  ...lineColumns
} = getTableColumns(purchaseOrderLines);

const {
  orgId: _rejectionOrg,
  orderId: _rejectionOrder,
  ...rejectionColumns
} = getTableColumns(purchaseRejections);

export const referenceOf = (orderId: string) => ({
  referenceType: 'retail.purchase_order',
  referenceId: orderId,
});

const linesSum = (expr: string) =>
  sql`(select coalesce(sum(${sql.raw(expr)}), 0) from ${purchaseOrderLines} line where line.order_id = ${purchaseOrders}.id)`.mapWith(
    Number,
  );

const withTotals = {
  ...columns,
  total: linesSum('line.quantity * line.unit_cost'),
  quantity: linesSum('line.quantity'),
  receivedQuantity: linesSum('line.received_quantity'),
  rejectedQuantity: linesSum('line.rejected_quantity'),
};

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: purchaseOrders.status },
  'subject.supplierId': { type: 'company', expr: purchaseOrders.supplierId },
  'subject.expectedAt': { type: 'date', expr: purchaseOrders.expectedAt },
  'subject.orderedAt': { type: 'date', expr: purchaseOrders.orderedAt },
  'subject.createdBy': { type: 'member', expr: purchaseOrders.createdBy },
} satisfies FilterFields;

export const orderErrors = {
  NOT_DRAFT: { status: 409, message: 'Only a draft order changes; this one has been sent' },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such purchase order' });

export const checkSupply = async (
  tx: Tx,
  { supplierId, lines }: { supplierId: string; lines: { productId: string }[] },
) => {
  await activeCompanyOf(tx, supplierId);
  await activeProducts(
    tx,
    lines.map((line) => line.productId),
  );
};

const checkedLines = async (tx: Tx, input: OrderInput) => {
  if (new Set(input.lines.map((line) => line.productId)).size !== input.lines.length)
    throw new ORPCError('BAD_REQUEST', { message: 'A product appears once on an order' });

  await checkSupply(tx, input);

  return input;
};

export const orderWithLines = async (tx: Tx, id: string) => {
  const [order] = await tx
    .select(withTotals)
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, id))
    .limit(1);

  if (!order) throw notFound();

  const lines = await tx
    .select(lineColumns)
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.orderId, id))
    .orderBy(asc(purchaseOrderLines.position));

  const rejections = await tx
    .select(rejectionColumns)
    .from(purchaseRejections)
    .where(eq(purchaseRejections.orderId, id))
    .orderBy(asc(purchaseRejections.rejectedAt), asc(purchaseRejections.id));

  return { ...order, lines, rejections, deliveries: await documentsOf(tx, referenceOf(id)) };
};

export const lockedOrder = async (tx: Tx, id: string) => {
  const [order] = await tx
    .select({ status: purchaseOrders.status, number: purchaseOrders.number })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, id))
    .for('update');

  if (!order) throw notFound();

  return order;
};

const insertLines = async (tx: Tx, orgId: string, orderId: string, input: OrderInput) => {
  if (input.lines.length === 0) return;

  await tx
    .insert(purchaseOrderLines)
    .values(input.lines.map((line, position) => ({ ...line, position, orgId, orderId })));
};

const list = reads(PERMISSIONS.purchaseView)
  .route({ method: 'GET', summary: 'List purchase orders, newest first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(PurchaseOrder), nextCursor: z.string().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const after = input.cursor
      ? sql`(${purchaseOrders.createdAt}, ${purchaseOrders.id}) < (select created_at, id from ${purchaseOrders} where id = ${input.cursor})`
      : undefined;

    const rows = await tx
      .select(withTotals)
      .from(purchaseOrders)
      .where(
        and(
          numberOrNoteMatch(purchaseOrders.number, purchaseOrders.note, input.search),
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          after,
        ),
      )
      .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.id))
      .limit(input.limit + 1);

    const page = rows.slice(0, input.limit);

    return {
      items: page,
      nextCursor: rows.length > input.limit ? (page.at(-1)?.id ?? null) : null,
    };
  });

const get = reads(PERMISSIONS.purchaseView)
  .route({ method: 'GET', summary: 'Get one purchase order with its lines and deliveries' })
  .input(z.object({ id: z.string() }))
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx } }) => orderWithLines(tx, input.id));

export const createOrder = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  input: OrderInput,
) => {
  const { lines: _lines, ...fields } = await checkedLines(tx, input);

  const number = await nextNumber(tx, member.orgId, 'purchase_order');

  const [created] = await tx
    .insert(purchaseOrders)
    .values({ ...fields, number, orgId: member.orgId, createdBy: member.userId })
    .returning({ id: purchaseOrders.id, number: purchaseOrders.number });

  if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

  await insertLines(tx, member.orgId, created.id, input);

  return created;
};

const create = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Create a draft purchase order' })
  .input(OrderInput)
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx, member } }) =>
    orderWithLines(tx, (await createOrder(tx, member, input)).id),
  );

const update = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Change a draft purchase order and replace its lines' })
  .errors(orderErrors)
  .input(OrderInput.extend({ id: z.string() }))
  .output(PurchaseOrderWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    if ((await lockedOrder(tx, id)).status !== 'draft') throw errors.NOT_DRAFT();

    const { lines: _lines, ...fields } = await checkedLines(tx, input);

    await tx.update(purchaseOrders).set(fields).where(eq(purchaseOrders.id, id));
    await tx.delete(purchaseOrderLines).where(eq(purchaseOrderLines.orderId, id));
    await insertLines(tx, member.orgId, id, input);

    return orderWithLines(tx, id);
  });

const remove = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Delete a draft purchase order' })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'draft') throw errors.NOT_DRAFT();

    await tx.delete(purchaseOrders).where(eq(purchaseOrders.id, input.id));

    return { id: input.id };
  });

export const orderProcedures = { list, get, create, update, remove };
