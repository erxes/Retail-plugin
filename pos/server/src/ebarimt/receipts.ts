import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { db } from '#/db/client.ts';
import { receipts } from '#/db/schema.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { sendReceipt } from './issue.ts';

/** A receipt as the till prints and lists it: everything but what went to and came from PosAPI. */
const ReceiptRow = createSelectSchema(receipts).omit({ request: true, response: true });

const { request: _request, response: _response, ...columns } = getTableColumns(receipts);

/** The order's receipts and returns, oldest first. */
const ofOrder = tillProcedure
  .input(z.object({ orderId: z.string().min(1) }))
  .output(z.array(ReceiptRow))
  .handler(({ context: { till }, input }) =>
    db
      .select(columns)
      .from(receipts)
      .where(and(eq(receipts.posId, till.posId), eq(receipts.orderId, input.orderId)))
      .orderBy(asc(receipts.createdAt)),
  );

/** Sends a receipt or return that failed (PosAPI refused it, or was out of reach) again. */
const retry = tillProcedure
  .input(z.object({ id: z.string().min(1) }))
  .output(ReceiptRow)
  .handler(async ({ context: { till }, input }) => {
    const [receipt] = await db
      .select(columns)
      .from(receipts)
      .where(and(eq(receipts.posId, till.posId), eq(receipts.id, input.id)));

    if (!receipt) throw new ORPCError('NOT_FOUND', { message: 'Баримт олдсонгүй' });

    if (receipt.status !== 'failed' || receipt.inactiveAt) {
      throw new ORPCError('CONFLICT', { message: 'Зөвхөн алдаатай баримтыг дахин илгээнэ' });
    }

    await sendReceipt(till, receipt);

    const [after] = await db.select(columns).from(receipts).where(eq(receipts.id, input.id));

    return after ?? receipt;
  });

export const receiptProcedures = { ofOrder, retry };
