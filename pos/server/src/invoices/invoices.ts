import { ORPCError } from '@orpc/server';
import { TillInvoice } from '@retail/api/pos-client';
import { and, desc, eq } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { callRetail, needsInternet } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { invoices, orders } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { announce } from '#/orders/events.ts';
import { orderDetail, paidSum } from '#/orders/queries.ts';
import type { Till } from '#/orders/save.ts';
import { Amount } from '#/orders/shapes.ts';

// Online payments at the till: the retail API asks core for an invoice through one of the POS's
// gateways (QPay and others), the till shows its QR and links, and asks after it until the payer
// paid. Paid, its amount is a payment on the order under the gateway's key. Needs the internet.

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

/** What the order's waiting invoices ask for. */
const waitingOf = async (orderId: string) =>
  (
    await db
      .select({ amount: invoices.amount })
      .from(invoices)
      .where(and(eq(invoices.orderId, orderId), eq(invoices.status, 'pending')))
  ).reduce((sum, invoice) => sum + invoice.amount, 0);

/**
 * Keeps what core says of the invoice. The first time it reads paid, what it paid goes on the
 * order as a payment of the gateway, unless the order was paid another way meanwhile.
 */
const applyStatus = async (till: Till, invoice: Invoice, now: TillInvoice) => {
  if (now.status === invoice.status) return invoice;

  const paid = await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(invoices)
      .set({ status: now.status, updatedAt: new Date() })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.status, invoice.status)))
      .returning();

    if (!changed || changed.status !== 'paid') return false;

    const order = await orderDetail(tx, till.posId, invoice.orderId);
    const amount = now.paidAmount ?? invoice.amount;

    if (order.paidAt || paidSum(order) + amount > order.totalAmount) {
      logger.warn(
        { invoiceId: invoice.id, orderId: order.id, amount },
        'invoice paid after the order was paid another way: refund it in erxes',
      );

      return false;
    }

    const gateway = till.config.paymentGateways.find((one) => one.id === invoice.gatewayId);

    await tx
      .update(orders)
      .set({
        paidAmounts: [
          ...order.paidAmounts,
          {
            type: gateway?.key ?? 'gateway',
            amount,
            info: { invoiceId: invoice.id, gatewayId: invoice.gatewayId },
          },
        ],
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    return true;
  });

  if (paid) announce({ posId: till.posId, orderId: invoice.orderId, kind: 'order' });

  return invoiceOf(till, invoice.id);
};

/** Cancels the order's invoices still waiting, as it is paid another way or deleted. */
export const cancelWaitingInvoices = async (till: Till, orderId: string) => {
  const waiting = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.status, 'pending')));

  await Promise.all(
    waiting.map((invoice) =>
      callRetail(till.token, '/invoices/cancel', TillInvoice, { id: invoice.id })
        .then((now) => applyStatus(till, invoice, now))
        .catch((error: unknown) => {
          logger.warn(
            { err: error, invoiceId: invoice.id, orderId },
            'invoice not cancelled: cancel it in erxes',
          );
        }),
    ),
  );
};

export const InvoiceCreate = z.object({
  orderId: z.string().min(1),
  gatewayId: z.string().min(1),
  amount: Amount.min(1),
});

/** An invoice for part or all of what the order has left, through one of the POS's gateways. */
const create = async (till: Till, input: z.infer<typeof InvoiceCreate>) => {
  const order = await orderDetail(db, till.posId, input.orderId);

  if (order.paidAt) throw new ORPCError('CONFLICT', { message: 'Захиалга төлөгдсөн байна' });

  if (!till.config.paymentGateways.some((gateway) => gateway.id === input.gatewayId)) {
    throw new ORPCError('BAD_REQUEST', { message: 'Энэ төлбөрийн хэрэгсэл POS-д алга' });
  }

  if (paidSum(order) + (await waitingOf(order.id)) + input.amount > order.totalAmount) {
    throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүн захиалгын үлдэгдлээс их байна' });
  }

  const invoice = await online(
    callRetail(till.token, '/invoices', TillInvoice, {
      orderId: order.id,
      number: order.number,
      amount: input.amount,
      gatewayId: input.gatewayId,
    }),
  );

  const now = new Date();

  const [saved] = await db
    .insert(invoices)
    .values({
      id: invoice.id,
      posId: till.posId,
      orderId: order.id,
      gatewayId: input.gatewayId,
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
};

/** Asks the retail API whether a waiting invoice is paid. */
const check = async (till: Till, id: string) => {
  const invoice = await invoiceOf(till, id);

  if (invoice.status !== 'pending') return invoice;

  return applyStatus(
    till,
    invoice,
    await online(callRetail(till.token, '/invoices/check', TillInvoice, { id })),
  );
};

/** The cashier backed out: the waiting invoice is cancelled, unless it was paid meanwhile. */
const cancel = async (till: Till, id: string) => {
  const invoice = await invoiceOf(till, id);

  if (invoice.status !== 'pending') return invoice;

  return applyStatus(
    till,
    invoice,
    await online(callRetail(till.token, '/invoices/cancel', TillInvoice, { id })),
  );
};

/** The order's invoices, newest first. */
const ofOrder = (till: Till, orderId: string) =>
  db
    .select()
    .from(invoices)
    .where(and(eq(invoices.posId, till.posId), eq(invoices.orderId, orderId)))
    .orderBy(desc(invoices.createdAt));

export const invoiceService = { create, check, cancel, ofOrder };
