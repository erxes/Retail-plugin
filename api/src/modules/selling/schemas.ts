import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { BILL_TYPES, orderLines, orders, PAYMENTS, products } from '#/db/schema.ts';

export const Order = createSelectSchema(orders)
  .omit({ orgId: true, confirmedAt: true })
  .extend({ companyName: z.string().nullable() });

const LineProduct = createSelectSchema(products).pick({
  code: true,
  name: true,
  unit: true,
  packSize: true,
  weightGrams: true,
});

/** A line, the gate its goods leave from (its pick list's, else its product's) and its product. */
export const OrderLine = createSelectSchema(orderLines)
  .omit({ orgId: true, orderId: true })
  .extend({ gateBranchId: z.string(), ...LineProduct.shape });

export const OrderWithLines = Order.extend({
  couponCode: z.string().nullable(),
  lines: z.array(OrderLine),
});

const Id = z.string().trim().min(1).max(100);

const nullableId = Id.nullish().transform((id) => id ?? null);

const LineInput = z.object({
  productId: Id,
  quantity: z.number().min(0.001).multipleOf(0.001).max(1e9),
  unitPrice: z.number().int().min(0).optional(),
  discount: z.number().int().min(0).default(0),
});

export const OrderFields = z.object({
  branchId: Id,
  toBranchId: nullableId,
  customerId: nullableId,
  companyId: nullableId,
  billType: z.enum(BILL_TYPES).default('person'),
  deliveryDate: z.iso
    .date()
    .nullish()
    .transform((day) => day ?? null),
  payment: z
    .enum(PAYMENTS)
    .nullish()
    .transform((payment) => payment ?? null),
  lines: z.array(LineInput).min(1).max(500),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((code) => code || null),
  pointsSpent: z.number().int().min(0).default(0),
  note: z.string().trim().max(2000).default(''),
});

export type OrderFields = z.infer<typeof OrderFields>;

/**
 * The kinds members start; a shop's own `portal` orders come through the portal. `clientKey` is
 * the app's own id for the order: sent again, it answers the order it made the first time.
 */
export const OrderInput = OrderFields.extend({
  kind: z.enum(['rep', 'pos', 'transfer']),
  clientKey: z.string().trim().min(1).max(100).optional(),
});

export type OrderInput = z.infer<typeof OrderInput>;

export const PaymentInput = z.object({
  cashAmount: z.number().int().min(0).default(0),
  cardAmount: z.number().int().min(0).default(0),
  mobileAmount: z.number().int().min(0).default(0),
  creditAmount: z.number().int().min(0).default(0),
  voucherCode: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((code) => code || null),
});

export type PaymentInput = z.infer<typeof PaymentInput>;
