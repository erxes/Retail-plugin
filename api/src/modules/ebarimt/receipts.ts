import { passCoreError } from '@erxes/plugin-sdk';
import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, getTableColumns, ilike, or } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core } from '#/core.ts';
import { ebarimtReceipts, RECEIPT_KINDS, RECEIPT_STATUSES } from '#/db/schema.ts';
import { callsCore, reads } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { sendReceipt } from './send.ts';

const { orgId: _orgId, ...columns } = getTableColumns(ebarimtReceipts);

const Receipt = createSelectSchema(ebarimtReceipts).omit({ orgId: true });

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: ebarimtReceipts.status },
  'subject.kind': { type: 'select', expr: ebarimtReceipts.kind },
  'subject.buyerType': { type: 'select', expr: ebarimtReceipts.buyerType },
  'subject.customerName': { type: 'text', expr: ebarimtReceipts.customerName },
  'subject.totalAmount': { type: 'number', expr: ebarimtReceipts.totalAmount },
  'subject.createdAt': { type: 'date', expr: ebarimtReceipts.createdAt },
} satisfies FilterFields;

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such receipt' });

const list = reads(PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary: "List orders' eBarimt receipts and their returns, the newest first",
  })
  .input(
    z.object({
      status: z.enum(RECEIPT_STATUSES).optional(),
      kind: z.enum(RECEIPT_KINDS).optional(),
      referenceId: z.string().optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Receipt))
  .handler(async ({ input, context: { tx, member } }) => {
    const like = input.search ? `%${escapeLike(input.search)}%` : null;

    const where = and(
      input.status ? eq(ebarimtReceipts.status, input.status) : undefined,
      input.kind ? eq(ebarimtReceipts.kind, input.kind) : undefined,
      input.referenceId ? eq(ebarimtReceipts.referenceId, input.referenceId) : undefined,
      like
        ? or(
            ilike(ebarimtReceipts.number, like),
            ilike(ebarimtReceipts.billId, like),
            ilike(ebarimtReceipts.customerName, like),
            ilike(ebarimtReceipts.customerTin, like),
          )
        : undefined,
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
    );

    const rows = await tx
      .select(columns)
      .from(ebarimtReceipts)
      .where(where)
      .orderBy(desc(ebarimtReceipts.createdAt), desc(ebarimtReceipts.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(ebarimtReceipts).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const resend = callsCore(PERMISSIONS.orderSell)
  .route({
    summary:
      'Send a receipt or return that failed to PosAPI again; an `unanswered` one may have been issued, so look it up in eBarimt first',
  })
  .input(z.object({ id: z.string() }))
  .output(Receipt)
  .handler(async ({ input, context: { member } }) => {
    const { receipt } = await sendReceipt(member.orgId, input.id, 'retry');

    if (!receipt) throw notFound();

    const { orgId: _org, ...row } = receipt;

    return row;
  });

const print = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'An issued receipt as a page to print, from core' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ paperSize: z.string(), html: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [receipt] = await tx
      .select({ coreReceiptId: ebarimtReceipts.coreReceiptId })
      .from(ebarimtReceipts)
      .where(eq(ebarimtReceipts.id, input.id));

    if (!receipt) throw notFound();

    if (!receipt.coreReceiptId)
      throw new ORPCError('CONFLICT', { message: 'The receipt is not issued yet' });

    return core
      .forOrg(member.orgId)
      .ebarimt.printReceipt({ id: receipt.coreReceiptId })
      .catch(passCoreError('eBarimt'));
  });

export const receiptProcedures = { list, resend, print };
