import { EbarimtSettings, Invoice, PaymentGateway } from '@erxes/core-contract';
import { z } from 'zod';
import { PRODUCT_UNITS } from '#/db/schema.ts';
import { Amount, BUYER_KINDS, Id, TILL_ORDER_TYPES, When } from './wire.ts';

// What `/pos-client` answers, as JSON on the wire. The POS hub (pos/server) imports these as
// `@retail/api/pos-client` and parses every answer with them, so each shape is written once.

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

const StaffPermissions = z.object({
  directDiscount: z.boolean().optional(),
  directDiscountLimit: z.number().min(0).max(100).optional(),
});

/** A store's POS: what its till sells as, and how. */
export const TillPos = z.object({
  id: z.string(),
  name: z.string(),
  /** The store it sells from: its stock goes down with each paid order. */
  branchId: z.string(),
  adminIds: z.array(z.string()),
  cashierIds: z.array(z.string()),
  paymentTypes: z.array(PaymentType),
  allowTypes: z.array(z.enum(TILL_ORDER_TYPES)),
  /** The first order number of a day, and how many numbers it may skip. */
  beginNumber: z.string().nullable(),
  maxSkipNumber: z.int().nullable(),
  /** Whole quantities only. */
  banFractions: z.boolean(),
  /** Stock: show it, and sell no more than it, offline too (except these categories). */
  showRemainder: z.boolean(),
  checkRemainder: z.boolean(),
  checkExcludeCategoryIds: z.array(z.string()),
  /** Paid orders get an eBarimt receipt from the config's PosAPI. */
  issueEbarimt: z.boolean(),
  /** Cashiers type it to open protected actions on the till. */
  orderPassword: z.string().nullable(),
  permissionConfig: z.object({
    admins: StaffPermissions.optional(),
    cashiers: StaffPermissions.extend({ seeReport: z.boolean().optional() }).optional(),
  }),
  uiOptions: z.object({
    logo: z.string().optional(),
    receiptIcon: z.string().optional(),
    colors: z.object({ primary: z.string().optional() }).optional(),
  }),
  initialCategoryIds: z.array(z.string()),
  /** Counts the changes to what the till pulls; the hub pulls again when it moves. */
  configRevision: z.int().min(0),
  lastSyncedAt: When.nullable(),
  createdAt: When,
  updatedAt: When,
});

/** A price list's price for a product, from a quantity up, within its dates. */
const PriceTier = z.object({
  minQuantity: z.number(),
  price: Amount,
  startsAt: When.nullable(),
  endsAt: When.nullable(),
});

/**
 * A product the till sells: its shelf price and the price lists' tiers for the store, so the hub
 * prices a sale as retail does, offline too: the lowest of the shelf price and each tier the
 * product's quantity reaches.
 */
export const TillProduct = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
  categoryId: z.string().nullable(),
  unit: z.enum(PRODUCT_UNITS),
  price: Amount,
  tiers: z.array(PriceTier),
  classificationCode: z.string().nullable(),
  cityTax: z.boolean(),
});

export type TillProduct = z.infer<typeof TillProduct>;

export const TillCategory = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
});

/** A cashier or admin with a till password; the till checks a sign-in against the hash. */
export const TillUser = z.object({
  id: z.string(),
  email: z.string().nullable(),
  fullName: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  isAdmin: z.boolean(),
  passwordHash: z.string(),
});

/** Where the till's receipts go: core's eBarimt config, its PosAPI and the merchant. */
export const EbarimtTaxpayer = EbarimtSettings.pick({
  id: true,
  name: true,
  posApiUrl: true,
  companyName: true,
  merchantTin: true,
  posNo: true,
  districtCode: true,
  branchNo: true,
  vatPercent: true,
  cityTaxPercent: true,
  classificationCode: true,
});

/** A payment gateway the till offers: core's connection, and what payers know it as. */
export const OfferedGateway = PaymentGateway.pick({
  id: true,
  key: true,
  name: true,
  integrationName: true,
  pays: true,
});

/** `GET /pos-client/config`: the POS, its products, categories and till users. */
export const ClientConfig = z.object({
  pos: TillPos,
  currency: z.string(),
  products: z.array(TillProduct),
  categories: z.array(TillCategory),
  users: z.array(TillUser),
  /** The POS's page in retail's settings. */
  settingsUrl: z.url(),
  /** Null: the POS issues no receipts, or core has no eBarimt config. */
  ebarimt: EbarimtTaxpayer.nullable(),
  paymentGateways: z.array(OfferedGateway),
});

export type ClientConfig = z.infer<typeof ClientConfig>;

/** `GET /pos-client/config/revision`. */
export const ConfigRevision = z.object({ revision: z.int().min(0) });

/** `GET /pos-client/ping`: retail and core can serve the till now. */
export const PosPing = z.object({ ok: z.boolean() });

/** `POST /pos-client/orders`: each pushed order's id in retail, or why it was refused. */
export const PushOrdersAnswer = z.object({
  orders: z.array(
    z.object({ clientId: z.string(), id: z.string().optional(), error: z.string().optional() }),
  ),
});

/** `POST /pos-client/covers`: the cash-up's id in retail. */
export const PushCoverAnswer = z.object({ id: z.string() });

/** `GET /pos-client/covers/reopened`: the cash-ups the office sent back, by the hub's ids. */
export const ReopenedCovers = z.object({ ids: z.array(z.string()) });

/** `POST /pos-client/covers/reopened`. */
export const ReopenedAnswer = z.object({ ok: z.boolean() });

/** Core's invoice for a till's order, with the QR and links the payer opens. */
export const TillInvoice = Invoice.pick({
  id: true,
  gatewayId: true,
  status: true,
  amount: true,
  currency: true,
  paidAmount: true,
  payment: true,
});

export type TillInvoice = z.infer<typeof TillInvoice>;

/** A customer or company as the till lists it. */
export const PosBuyer = z.object({
  id: z.string(),
  kind: z.enum(BUYER_KINDS),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  code: z.string().nullable(),
});

export type PosBuyer = z.infer<typeof PosBuyer>;

/** `POST /pos-client/buyers/search`. */
export const PosBuyers = z.object({ buyers: z.array(PosBuyer) });

/** `POST /pos-client/remainders`: each product's free stock at the store. */
export const PosRemainders = z.object({
  remainders: z.array(z.object({ productId: z.string(), remainder: z.number() })),
});

/** A company's registration or tax number, to look it up at the tax office. */
export const CompanyLookup = z.object({ no: z.string().trim().min(7).max(20) });

/** What the tax office knows of a company. */
export const TaxpayerCompany = z.object({ tin: z.string(), name: z.string().nullable() });

export { Id };

export {
  ClientOrder,
  PosBuyerCreate,
  PosBuyerSearch,
  PosRemainderQuery,
  PushCover,
  PushOrders,
  ReopenedAck,
  TillInvoiceCreate,
  TillInvoiceRef,
  TillReceipt,
} from './schemas.ts';

export {
  BUYER_KINDS,
  COVER_STATUSES,
  CoverDetail,
  DeliveryInfo,
  PaidAmount,
  ReturnInfo,
  TerminalResult,
  TILL_BUYER_TYPES,
  TILL_ORDER_STATUSES,
  TILL_ORDER_TYPES,
} from './wire.ts';
