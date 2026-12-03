import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { purchaseOrderLines, purchaseOrders } from '#/db/schema.ts';

const PurchaseOrderRow = createSelectSchema(purchaseOrders).omit({ orgId: true });

const Totals = z.object({
  total: z.number(),
  quantity: z.number(),
  receivedQuantity: z.number(),
});

export const PurchaseOrder = PurchaseOrderRow.extend(Totals.shape);

const PurchaseLine = createSelectSchema(purchaseOrderLines).omit({ orgId: true });

const Delivery = z.object({ id: z.string(), number: z.string(), documentDate: z.date() });

export const PurchaseOrderWithLines = PurchaseOrder.extend({
  lines: z.array(PurchaseLine),
  deliveries: z.array(Delivery),
});

const Id = z.string().trim().min(1).max(100);

const LineInput = z.object({
  productId: Id,
  quantity: z.number().positive(),
  unitCost: z.number().min(0).default(0),
});

export const OrderInput = z.object({
  supplierId: Id,
  branchId: Id,
  expectedAt: z.coerce.date().nullish(),
  note: z.string().trim().max(2000).default(''),
  lines: z.array(LineInput).max(1000).default([]),
});

export type OrderInput = z.infer<typeof OrderInput>;

export const DeliveryInput = z.object({
  id: z.string(),
  receivedAt: z.coerce.date().optional(),
  extraCost: z.number().min(0).default(0),
  lines: z
    .array(
      z.object({
        productId: Id,
        quantity: z.number().positive(),
        lotNumber: z
          .string()
          .trim()
          .max(100)
          .nullish()
          .transform((value) => value || null),
        expiresAt: z.coerce
          .date()
          .nullish()
          .transform((value) => value ?? null),
      }),
    )
    .min(1)
    .max(1000)
    .refine(
      (lines) =>
        new Set(lines.map((line) => `${line.productId}/${line.lotNumber ?? ''}`)).size ===
        lines.length,
      { message: 'A product appears once in a delivery per lot' },
    ),
});

export type DeliveryInput = z.infer<typeof DeliveryInput>;

export const Excess = z.object({
  productId: z.string(),
  outstanding: z.number(),
  received: z.number(),
});
