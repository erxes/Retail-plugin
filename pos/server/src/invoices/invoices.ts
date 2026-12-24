import { ORPCError } from '@orpc/server';
import { TillInvoice } from '@retail/api/pos-client';
import { and, desc, eq } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { callRetail, needsInternet } from '#/configs/cloud.ts';
import { db, type Tx } from '#/db/client.ts';
import { invoices } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { announce } from '#/orders/events.ts';
import { orderDetail, type OrderDetail, paidSum } from '#/orders/queries.ts';
import type { Till } from '#/orders/save.ts';
import { Amount } from '#/orders/shapes.ts';
import { onlineSums, placePaid } from './online.ts';

// Online payments at the till: the retail API asks core for an invoice through one of the POS's
// gateways (QPay and others), the till shows its QR and links, and asks after it until the payer
// paid. Paid, its amount is a payment on the order (`online.ts`). Needs the internet.

type Invoice = typeof invoices.$inferSelect;

export const InvoiceRow = createSelectSchema(invoices, { payment: TillInvoice.shape.payment });

/** Out of reach: the till says an online payment needs the internet. */
const online = <T>(call: Promise<T>) =>
  needsInternet(call, 'Онлайн төлбөрт интернэт хэрэгтэй: холболтоо шалгаад дахин оролдоно уу');

const invoiceOf = async (till: Till, id: string) => {
  const [found] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.posId, till.posId), eq(invoices.id, id)));

  if (!found) throw new ORPCError('NOT_FOUND', { message: 'Нэхэмжлэх олдсонгүй' });

  return found;
};

/**
 * Keeps what core says of the invoice. The first time it reads paid, what it paid goes on the
 * order, unless the order was closed, or typed full, another way meanwhile.
 */
const applyStatus = async (till: Till, invoice: Invoice, now: TillInvoice) => {
  if (now.status === invoice.status) return invoice;

  const amount = Math.min(now.paidAmount ?? invoice.amount, invoice.amount);

  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(invoices)
      .set({ status: now.status, amount, updatedAt: new Date() })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.status, invoice.status)))
      .returning();

    if (changed?.status !== 'paid') return;

    const order = await orderDetail(tx, till.posId, invoice.orderId);
    const placed = order.paidAt ? [] : await placePaid(tx, till.config, order);

    if (!placed.some((paid) => paid.info?.invoiceId === invoice.id)) {
      logger.warn(
        { invoiceId: invoice.id, orderId: order.id, amount, closed: order.paidAt !== null },
        'invoice paid after the order was paid another way: refund it in erxes once it is closed',
      );
    }
  });

  announce({ posId: till.posId, orderId: invoice.orderId, kind: 'order' });

  return invoiceOf(till, invoice.id);
};

/** How long a sale may be held up by erxes for its waiting invoices. */
const CANCEL_MS = 10_000;

const askToCancel = (till: Till, id: string, timeoutMs?: number) =>
  callRetail(till, '/invoices/cancel', TillInvoice, { id }, { timeoutMs });

/**
 * Cancels the order's invoices still waiting, before it is closed, deleted or priced below them. One
 * the payer paid first goes on the order instead; one erxes can't be asked about still waits.
 */
export const cancelWaitingInvoices = async (till: Till, orderId: string) => {
  const waiting = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.posId, till.posId),
        eq(invoices.orderId, orderId),
        eq(invoices.status, 'pending'),
      ),
    );

  await Promise.all(
    waiting.map((invoice) =>
      askToCancel(till, invoice.id, CANCEL_MS)
        .then((now) => applyStatus(till, invoice, now))
        .catch((error: unknown) => {
          logger.warn({ err: error, invoiceId: invoice.id, orderId }, 'invoice not cancelled');
        }),
    ),
  );
};

export const InvoiceCreate = z.object({
  orderId: z.string().min(1),
  gatewayId: z.string().min(1),
  amount: Amount.min(1),
});

/** Refuses an invoice the order has no room for, beside its payments and its waiting invoices. */
const checkRoom = async (tx: Tx, order: OrderDetail, amount: number) => {
  if (order.paidAt) throw new ORPCError('CONFLICT', { message: 'Захиалга төлөгдсөн байна' });

  const { waiting } = await onlineSums(tx, order.id);

  if (paidSum(order) + waiting + amount > order.totalAmount) {
    throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүн захиалгын үлдэгдлээс их байна' });
  }
};

/** Keeps the invoice for its order as it is now: it may have been paid or changed meanwhile. */
const keep = (till: Till, orderId: string, gatewayId: string, invoice: TillInvoice) =>
  db.transaction(async (tx) => {
    await checkRoom(tx, await orderDetail(tx, till.posId, orderId), invoice.amount);

    const now = new Date();

    const [saved] = await tx
      .insert(invoices)
      .values({
        id: invoice.id,
        posId: till.posId,
        orderId,
        gatewayId,
        amount: invoice.amount,
        status: invoice.status,
        payment: invoice.payment,
        createdBy: till.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!saved) throw new Error(`Invoice ${invoice.id} was not kept`);

    return saved;
  });

/** An invoice for part or all of what the order has left, through one of the POS's gateways. */
const create = async (till: Till, input: z.infer<typeof InvoiceCreate>) => {
  const order = await orderDetail(db, till.posId, input.orderId);

  if (!till.config.paymentGateways.some((gateway) => gateway.id === input.gatewayId)) {
    throw new ORPCError('BAD_REQUEST', { message: 'Энэ төлбөрийн хэрэгсэл касст алга' });
  }

  await checkRoom(db, order, input.amount);

  const invoice = await online(
    callRetail(till, '/invoices', TillInvoice, {
      orderId: order.id,
      number: order.number,
      amount: input.amount,
      gatewayId: input.gatewayId,
    }),
  );

  return keep(till, order.id, input.gatewayId, invoice).catch(async (error: unknown) => {
    // No payer has seen it: it goes, so none can pay it.
    await askToCancel(till, invoice.id).catch((failure: unknown) => {
      logger.warn({ err: failure, invoiceId: invoice.id }, 'invoice not kept nor cancelled');
    });

    throw error;
  });
};

/** Asks the retail API whether a waiting invoice is paid. */
const check = async (till: Till, id: string) => {
  const invoice = await invoiceOf(till, id);

  if (invoice.status !== 'pending') return invoice;

  return applyStatus(
    till,
    invoice,
    await online(callRetail(till, '/invoices/check', TillInvoice, { id })),
  );
};

/** The cashier backed out: the waiting invoice is cancelled, unless it was paid meanwhile. */
const cancel = async (till: Till, id: string) => {
  const invoice = await invoiceOf(till, id);

  if (invoice.status !== 'pending') return invoice;

  return applyStatus(till, invoice, await online(askToCancel(till, id)));
};

/** The order's invoices, newest first. */
const ofOrder = (till: Till, orderId: string) =>
  db
    .select()
    .from(invoices)
    .where(and(eq(invoices.posId, till.posId), eq(invoices.orderId, orderId)))
    .orderBy(desc(invoices.createdAt));

export const invoiceService = { create, check, cancel, ofOrder };
