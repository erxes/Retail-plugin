import { DeliveryInfo, PaidAmount, TillCoupon } from '@retail/api/pos-client';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import {
  BILL_TYPES,
  BUYER_TYPES,
  ORDER_STATUSES,
  ORDER_TYPES,
  orderItems,
  orders,
} from '#/db/schema.ts';

// What the till sends about orders, and the orders the hub answers with. Amounts are whole minor
// units of the POS's currency.

export const Amount = z.int().min(0).max(Number.MAX_SAFE_INTEGER);
const Text = z.string().trim().max(2000);
const Id = z.string().trim().min(1).max(100);

export { PaidAmount };

/** What went back to the buyer of a returned sale. */
const ReturnInfo = z.object({
  cashAmount: Amount,
  paidAmounts: z.array(PaidAmount),
  returnedAt: z.string(),
  returnedBy: z.string(),
  /** The cashier whose cash gave it back; none on one kept before the till asked. */
  givenBy: z.string().optional(),
  description: z.string().optional(),
});

export type ReturnInfo = z.infer<typeof ReturnInfo>;

/** An order as the hub keeps it. */
export const OrderRow = createSelectSchema(orders, {
  paidAmounts: z.array(PaidAmount),
  deliveryInfo: DeliveryInfo.nullable(),
  returnInfo: ReturnInfo.nullable(),
  coupon: TillCoupon.nullable(),
});

/** A line as the hub keeps it. */
const OrderItemRow = createSelectSchema(orderItems);

/** An order with its lines, in the till's order. */
export const OrderWithItems = OrderRow.extend({ items: z.array(OrderItemRow) });

/** A line as the hub prices it, before it has an order: a new one has no id yet. */
export const PricedLine = OrderItemRow.omit({
  id: true,
  orderId: true,
  position: true,
  createdAt: true,
}).extend({ id: Id.optional() });

/** The cart priced as saving it would. */
export const OrderPreview = z.object({ lines: z.array(PricedLine), total: z.int() });

export const ItemInput = z.object({
  /** A line already on the order keeps its id; a new one has the till's draft id or none. */
  id: Id.optional(),
  productId: Id,
  quantity: z.number().positive().max(1_000_000),
  description: Text.nullish(),
});

export type ItemInput = z.infer<typeof ItemInput>;

/** The cart the till saves as an order: new without `id`, the same order again with it. */
export const OrderInput = z.object({
  id: Id.optional(),
  /** The id the page gives a new order: sent again because the answer was lost, it is that order. */
  newId: z.uuid().optional(),
  type: z.enum(ORDER_TYPES).default('take'),
  items: z.array(ItemInput).min(1).max(500),
  description: Text.nullish(),
  dueAt: z.coerce.date().nullish(),
  buyerType: z.enum(BUYER_TYPES).nullish(),
  buyerId: Id.nullish(),
  buyerName: z.string().trim().max(200).nullish(),
  deliveryInfo: DeliveryInfo.nullish(),
  /** The cashier's discount on the order, within their limit in the POS's permission settings. */
  directDiscount: z.number().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  directIsAmount: z.boolean().default(false),
});

export type OrderInput = z.infer<typeof OrderInput>;

export const OrderId = z.object({ id: Id });

/** An order to delete, with the POS's order password when it has one. */
export const CancelInput = OrderId.extend({ password: z.string().max(100).optional() });

export const AddPayment = z.object({
  id: Id,
  /**
   * What the page saw as paid on the order. When it is another sum now, nothing is added: a payment
   * sent again because its answer was lost is not counted twice.
   */
  paidBefore: Amount.optional(),
  cashAmount: Amount.default(0),
  mobileAmount: Amount.default(0),
  paidAmounts: z.array(PaidAmount).max(30).default([]),
});

export const Settle = z.object({
  id: Id,
  billType: z.enum(BILL_TYPES).default('person'),
  /** A company's registration number, for its eBarimt receipt. */
  registerNumber: z
    .string()
    .trim()
    .regex(/^\d{7,12}$/, 'Регистрийн дугаар 7-12 оронтой тоо байна')
    .nullish(),
  companyName: z.string().trim().max(300).nullish(),
  /** A person's eBarimt consumer number, for their receipt. */
  consumerNo: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Хэрэглэгчийн дугаар 8 оронтой тоо байна')
    .nullish(),
});

export const ReturnInput = z.object({
  id: Id,
  cashAmount: Amount.default(0),
  paidAmounts: z.array(PaidAmount).max(30).default([]),
  /** The cashier whose cash gives it back; without one, the hub's guess (`likelyGiver`). */
  givenBy: Id.optional(),
  description: Text.optional(),
});

export const OrderFilter = z.object({
  search: z.string().trim().max(100).optional(),
  statuses: z.array(z.enum(ORDER_STATUSES)).max(ORDER_STATUSES.length).optional(),
  types: z.array(z.enum(ORDER_TYPES)).max(ORDER_TYPES.length).optional(),
  /** Paid orders only, or unpaid only. */
  paid: z.boolean().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  userId: Id.optional(),
  /** Orders due in this range. */
  dueFrom: z.coerce.date().optional(),
  dueTo: z.coerce.date().optional(),
  sortField: z.enum(['createdAt', 'updatedAt']).default('createdAt'),
  sortDirection: z.enum(['asc', 'desc']).default('desc'),
  page: z.int().min(1).default(1),
  perPage: z.int().min(1).max(200).default(20),
});
