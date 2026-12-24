import { z } from 'zod';
import {
  Amount,
  BUYER_KINDS,
  COVER_STATUSES,
  CoverDetail,
  DeliveryInfo,
  Id,
  PaidAmount,
  ReturnInfo,
  TILL_BUYER_TYPES,
  TILL_ORDER_STATUSES,
  TILL_ORDER_TYPES,
  TILL_PLATFORMS,
  When,
} from '#/db/till.ts';

// What the POS hub sends `/pos-client`. Every body is parsed here before anything is written.

const Text = z.string().trim().max(2000);

const ClientLine = z.object({
  productId: Id,
  name: z.string().trim().min(1).max(500),
  quantity: z.number().positive().max(1_000_000),
  unitPrice: Amount,
  discount: Amount.default(0),
  description: Text.nullish(),
});

/**
 * A receipt the till issued at the shop's PosAPI, or its return, as the till keeps it. Its ids are
 * the till's; `returnOfId` names the till's receipt a return gives back.
 */
export const TillReceipt = z.object({
  id: Id,
  kind: z.enum(['put', 'return']),
  status: z.enum(['pending', 'success', 'failed']),
  type: z.enum(['B2C_RECEIPT', 'B2B_RECEIPT']).nullish(),
  ebarimtId: Id.nullish(),
  returnOfId: Id.nullish(),
  customerTin: z.string().max(50).nullish(),
  customerName: z.string().max(500).nullish(),
  consumerNo: z.string().max(50).nullish(),
  totalAmount: Amount.default(0),
  totalVat: Amount.default(0),
  totalCityTax: Amount.default(0),
  billId: z.string().max(100).nullish(),
  billDate: z.string().max(50).nullish(),
  lottery: z.string().max(100).nullish(),
  qrData: z.string().max(10_000).nullish(),
  error: z.string().max(2000).nullish(),
  request: z.record(z.string(), z.unknown()).nullish(),
  response: z.unknown().optional(),
  inactiveAt: When.nullish(),
});

export type TillReceipt = z.infer<typeof TillReceipt>;

export const ClientOrder = z.object({
  /** The hub's id for the order: sending it again updates the same order. */
  id: Id,
  number: z.string().trim().min(1).max(50),
  status: z.enum(TILL_ORDER_STATUSES).default('new'),
  type: z.enum(TILL_ORDER_TYPES).default('take'),
  description: Text.nullish(),
  userId: Id.nullish(),
  buyerType: z.enum(TILL_BUYER_TYPES).nullish(),
  buyerId: Id.nullish(),
  totalAmount: Amount,
  cashAmount: Amount.default(0),
  mobileAmount: Amount.default(0),
  paidAmounts: z.array(PaidAmount).max(30).default([]),
  createdAt: When,
  paidAt: When.nullish(),
  dueAt: When.nullish(),
  returnInfo: ReturnInfo.nullish(),
  deliveryInfo: DeliveryInfo.nullish(),
  /** The coupon on it and what that took off: its lines come to the total and this. */
  couponId: Id.nullish(),
  couponDiscount: Amount.default(0),
  /** The gift voucher that paid a part of it, beside `paidAmounts`. */
  voucherId: Id.nullish(),
  voucherAmount: Amount.default(0),
  lines: z.array(ClientLine).max(500),
  /** The eBarimt receipts and returns the till issued for it, pushed again when one changes. */
  receipts: z.array(TillReceipt).max(20).default([]),
});

export type ClientOrder = z.infer<typeof ClientOrder>;

export const PushOrders = z.object({ orders: z.array(ClientOrder).min(1).max(100) });

export const PushCover = z.object({
  id: Id,
  status: z.enum(COVER_STATUSES).default('new'),
  beginAt: When.nullish(),
  endAt: When.nullish(),
  description: Text.nullish(),
  userId: Id.nullish(),
  details: z.array(CoverDetail).max(50).default([]),
});

/** The sent-back cash-ups the hub has opened again, by its own ids. */
export const ReopenedAck = z.object({ ids: z.array(Id).max(1000) });

const BuyerText = z.string().trim().max(200);

export const PosBuyerSearch = z.object({
  kind: z.enum(BUYER_KINDS),
  search: BuyerText.min(1),
});

export const PosBuyerCreate = z
  .object({
    firstName: BuyerText.min(1),
    lastName: BuyerText.optional(),
    primaryPhone: BuyerText.optional(),
    primaryEmail: z.email().optional(),
  })
  .refine((buyer) => Boolean(buyer.primaryPhone ?? buyer.primaryEmail), {
    message: 'Give a phone or an email',
    path: ['primaryPhone'],
  });

/** `POST /pos-client/codes/left`: the coupon and the voucher the till's order has now, if any. */
export const TillCodesLeft = z.object({
  /** The till's id for the order. */
  orderId: Id,
  couponId: Id.nullable(),
  voucherId: Id.nullable(),
});

/** `POST /pos-client/codes`: a coupon's or a voucher's code for the till's unpaid order. */
export const TillCodeUse = TillCodesLeft.extend({
  code: z.string().trim().min(1).max(200),
  /** What the order comes to without a coupon. */
  subtotal: Amount,
  /** The buyer, when it is a person: a voucher may be one customer's. */
  customerId: Id.nullable(),
});

/** `POST /pos-client/invoices`: an invoice for the till's unpaid order, through one of its gateways. */
export const TillInvoiceCreate = z.object({
  orderId: Id,
  number: z.string().trim().min(1).max(50),
  amount: Amount.min(1),
  gatewayId: Id,
});

/** `POST /pos-client/invoices/check` and `/invoices/cancel`. */
export const TillInvoiceRef = z.object({ id: Id });

/** A device setting itself up as a till, with the code the web showed for the POS. */
export const DeviceConnect = z.object({
  /** As the shop typed it: case, spaces and dashes don't matter. */
  code: z.string().trim().min(1).max(40),
  /**
   * What the device calls itself at this retail's address, the same each time: with it a device whose
   * answer was lost sends its code again, and one set up anew comes back as the same till. It calls
   * itself otherwise at any other address, so what one was told opens no till elsewhere.
   */
  deviceKey: Id,
  platform: z.enum(TILL_PLATFORMS),
  /** What the device is called: a computer's name, a tablet's model. */
  model: z.string().trim().max(100),
  /** The app's version. */
  version: z.string().trim().max(50),
});
