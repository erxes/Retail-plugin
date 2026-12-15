import { z } from 'zod';
import { tillProcedure } from '#/orders/orders.ts';
import { InvoiceCreate, InvoiceRow, invoiceService } from './invoices.ts';

const InvoiceId = z.object({ id: z.string().min(1) });

/** Online payments at the till; each needs the internet. */
export const invoiceProcedures = {
  /** An invoice through one of the POS's gateways, with the QR and links the payer opens. */
  create: tillProcedure
    .input(InvoiceCreate)
    .output(InvoiceRow)
    .handler(({ context: { till }, input }) => invoiceService.create(till, input)),
  /** Whether the payer paid; paid, its amount goes on the order. */
  check: tillProcedure
    .input(InvoiceId)
    .output(InvoiceRow)
    .handler(({ context: { till }, input }) => invoiceService.check(till, input.id)),
  /** Cancels a waiting invoice the cashier backed out of. */
  cancel: tillProcedure
    .input(InvoiceId)
    .output(InvoiceRow)
    .handler(({ context: { till }, input }) => invoiceService.cancel(till, input.id)),
  /** The order's invoices, newest first. */
  ofOrder: tillProcedure
    .input(z.object({ orderId: z.string().min(1) }))
    .output(z.array(InvoiceRow))
    .handler(({ context: { till }, input }) => invoiceService.ofOrder(till, input.orderId)),
};
