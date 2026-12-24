import { z } from 'zod';

// The parts of a till's order and cash-up and its POS's payment types, as the POS hub (pos/server)
// keeps them and `/pos-client` takes them: one shape on both sides, kept as JSON on retail_pos and
// retail_pos_covers.

export const Id = z.string().trim().min(1).max(100);

/** Money in minor units, 1/100 MNT. */
export const Amount = z.int().min(0).max(Number.MAX_SAFE_INTEGER);

/** Money a cash-up can owe: cash given back for a sale paid another way takes it below zero. */
const SignedAmount = z.int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);

export const When = z.coerce.date();

/** How a till sale is taken: carried out, kept to pay later, or delivered. */
export const TILL_ORDER_TYPES = ['take', 'save', 'delivery'] as const;

/** A till order: open, waiting to be paid, paid, or given back. */
export const TILL_ORDER_STATUSES = ['new', 'pending', 'complete', 'return'] as const;

export const TILL_BUYER_TYPES = ['customer', 'company', 'user'] as const;

/** Who a till looks up and sells to: a person, or a company. */
export const BUYER_KINDS = ['customer', 'company'] as const;

/** What a till's app runs on. */
export const TILL_PLATFORMS = ['windows', 'mac', 'linux', 'android', 'ios'] as const;

export type TillPlatform = (typeof TILL_PLATFORMS)[number];

/** A cash-up is `new` until confirmed; `reconf`: the office sent it back to count again. */
export const COVER_STATUSES = ['new', 'reconf', 'confirm'] as const;

/** A payment besides cash: card, QPay, a transfer; its `type` is the POS's payment type. */
export const PaidAmount = z.object({
  type: z.string().trim().min(1).max(50),
  amount: Amount,
  info: z.record(z.string(), z.unknown()).optional(),
});

export type PaidAmount = z.infer<typeof PaidAmount>;

/** The payment type of a gift voucher a till used by its code: none of the POS's own has this name. */
export const GIFT_VOUCHER = 'giftVoucher';

/** What a coupon takes off an order: a percent of it, or an amount. */
export const COUPON_KINDS = ['percent', 'amount'] as const;

/** A coupon as a till keeps it on an order, to price the order again with it. */
export const TillCoupon = z.object({
  id: Id,
  code: z.string(),
  kind: z.enum(COUPON_KINDS),
  /** The percent, or the amount. */
  value: z.int().min(1),
  /** What the order comes to without it, at the least, for it to take anything off. */
  minTotal: Amount,
});

export type TillCoupon = z.infer<typeof TillCoupon>;

/** Where a delivery goes, as the till took it. */
export const DeliveryInfo = z.object({
  address: z.string().trim().max(500).optional(),
  description: z.string().trim().max(2000).optional(),
  phone: z.string().trim().max(50).optional(),
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
});

export type DeliveryInfo = z.infer<typeof DeliveryInfo>;

/** What a return gave back, and how. */
export const ReturnInfo = z.object({
  cashAmount: Amount.default(0),
  paidAmounts: z.array(PaidAmount).max(30).default([]),
  returnedAt: z.iso.datetime(),
  returnedBy: Id.optional(),
  description: z.string().trim().max(2000).optional(),
});

export type ReturnInfo = z.infer<typeof ReturnInfo>;

/** A settlement the till asked a bank's card terminal for, kept before the terminal answers. */
export const TerminalResult = z.object({
  id: z.string().trim().min(1).max(100),
  response: z
    .string()
    .min(1)
    .max(512 * 1024)
    .optional(),
  createdAt: z.iso.datetime(),
});

export type TerminalResult = z.infer<typeof TerminalResult>;

/** One payment type's part of a cash-up: what the orders took, what the cashier counted. */
export const CoverDetail = z.object({
  paidType: z.string().trim().min(1).max(50),
  expected: SignedAmount.default(0),
  counted: Amount.default(0),
  /** The cash counted: how many of each note. */
  paidSummary: z
    .array(
      z.object({
        kind: z.string().max(50),
        kindOfVal: z.number(),
        value: z.number(),
        amount: Amount,
      }),
    )
    .max(100)
    .default([]),
  terminalResults: z.array(TerminalResult).max(100).default([]),
});

export type CoverDetail = z.infer<typeof CoverDetail>;

/** A way the till takes money besides cash: card, QPay, a transfer. */
export const PaymentType = z.object({
  type: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1).max(100),
  icon: z.string().trim().max(60).optional(),
  /** Paid by an online invoice through one of the POS's gateways, never typed in. */
  online: z.boolean().optional(),
  /** Only for a sale with a customer. */
  mustCustomer: z.boolean().optional(),
  /** Never beside another payment on the same sale. */
  notSplit: z.boolean().optional(),
  /** Its share of the sale gets no eBarimt receipt. */
  skipEbarimt: z.boolean().optional(),
  /** Settings the till reads, as JSON text: `{ "port": "8500" }` for a bank's card terminal. */
  config: z.string().trim().max(1000).optional(),
});

export type PaymentType = z.infer<typeof PaymentType>;
