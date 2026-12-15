import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { REFUND_METHODS, RETURN_REASONS, returnLines, returns } from '#/db/schema.ts';

const ReturnRow = createSelectSchema(returns).omit({ orgId: true });

export const Return = ReturnRow.extend({
  amount: z.number(),
  quantity: z.number(),
  orderNumber: z.string(),
  branchId: z.string(),
  customerId: z.string().nullable(),
  companyId: z.string().nullable(),
});

const ReturnLine = createSelectSchema(returnLines).omit({ orgId: true, returnId: true });

export const ReturnWithLines = Return.extend({ lines: z.array(ReturnLine) });

export const ReturnableLine = z.object({
  orderLineId: z.string(),
  productId: z.string(),
  quantity: z.number(),
  returned: z.number(),
  unitRefund: z.number(),
});

const Id = z.string().trim().min(1).max(100);

const LineInput = z.object({
  orderLineId: Id,
  quantity: z.number().min(0.001).multipleOf(0.001).max(1e9),
  reason: z.enum(RETURN_REASONS),
  restock: z.boolean().optional(),
});

export const ReturnFields = z.object({
  refundMethod: z.enum(REFUND_METHODS),
  note: z.string().trim().max(2000).default(''),
  lines: z
    .array(LineInput)
    .min(1)
    .max(500)
    .refine((lines) => new Set(lines.map((line) => line.orderLineId)).size === lines.length, {
      message: 'An order line appears once on a return',
    }),
});

export type ReturnFields = z.infer<typeof ReturnFields>;

export const ReturnInput = ReturnFields.extend({ orderId: Id });

export type ReturnInput = z.infer<typeof ReturnInput>;
