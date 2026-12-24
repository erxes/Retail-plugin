import {
  primaryKey,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import type { PaidAmount, ReturnInfo } from '#/orders/shapes.ts';
import {
  COVER_STATUSES,
  type CoverDetail,
  type DeliveryInfo,
  TILL_BUYER_TYPES as BUYER_TYPES,
  TILL_ORDER_STATUSES as ORDER_STATUSES,
  TILL_ORDER_TYPES as ORDER_TYPES,
  type TillCoupon,
  type TillInvoice,
} from '@retail/api/pos-client';
import type { LogChange } from '#/logs/shapes.ts';

/** The device's own name for itself, one row; each retail is told another made of it (`configs/connect.ts`). */
export const thisDevice = sqliteTable('device', { key: text().primaryKey() });

/** A POS this device sells for: where its retail is, the device's token there, and its config. */
export const poses = sqliteTable('poses', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** The retail it was connected to; none for a POS from before devices had tokens of their own. */
  retailUrl: text(),
  token: text().notNull(),
  /** `/pos-client/config` as sent; read back through `ClientConfig` (`configs/stored.ts`). */
  config: text({ mode: 'json' }).notNull(),
  /** The config's `pos.configRevision`: erxes' revision moving past it pulls the config again. */
  revision: integer(),
  pulledAt: integer({ mode: 'timestamp_ms' }).notNull(),
  /** When the hub last fetched the store's stock; none yet, no product's stock is known. */
  stockAt: integer({ mode: 'timestamp_ms' }),
});

/**
 * A product's free stock at the store, as the hub last fetched it from retail, less what it sold since:
 * the till shows it and, with `checkRemainder`, sells no more than it, offline too. A product with no
 * row has none.
 */
export const remainders = sqliteTable(
  'remainders',
  {
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    productId: text().notNull(),
    remainder: real().notNull(),
  },
  (t) => [primaryKey({ columns: [t.posId, t.productId] })],
);

/** A cashier signed in on a device: the till keeps the token, the hub its hash. */
export const sessions = sqliteTable('sessions', {
  tokenHash: text().primaryKey(),
  posId: text()
    .notNull()
    .references(() => poses.id, { onDelete: 'cascade' }),
  userId: text().notNull(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

export { BUYER_TYPES, ORDER_STATUSES, ORDER_TYPES };

/** The eBarimt receipt the buyer takes: a person's or a company's. */
export const BILL_TYPES = ['person', 'company'] as const;

/** Whether the retail API has an order or cash-up as the hub has it now. */
export const SYNC_STATES = ['local', 'pending', 'synced', 'refused'] as const;

/** An order taken on a till. Amounts are in the currency's minor units, as the retail API keeps them. */
export const orders = sqliteTable(
  'orders',
  {
    id: text().primaryKey(),
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    /** `YYYYMMDD_0001`: the day and its count, as the old client numbered them. */
    number: text().notNull(),
    status: text({ enum: ORDER_STATUSES }).notNull().default('new'),
    type: text({ enum: ORDER_TYPES }).notNull().default('take'),
    userId: text(),
    description: text(),
    dueAt: integer({ mode: 'timestamp_ms' }),
    buyerType: text({ enum: BUYER_TYPES }),
    buyerId: text(),
    buyerName: text(),
    billType: text({ enum: BILL_TYPES }),
    registerNumber: text(),
    companyName: text(),
    totalAmount: integer().notNull().default(0),
    /** The cashier's discount on the whole order: a percent, or an amount when `directIsAmount`. */
    directDiscount: real().notNull().default(0),
    directIsAmount: integer({ mode: 'boolean' }).notNull().default(false),
    /** The coupon on it, as retail had it then: what it takes off is on the lines. */
    coupon: text({ mode: 'json' }).$type<TillCoupon>(),
    /**
     * Retail holds a coupon or a voucher for it, or may: its answer can be lost. Deleted, the order
     * lets them go first.
     */
    codesHeld: integer({ mode: 'boolean' }).notNull().default(false),
    cashAmount: integer().notNull().default(0),
    mobileAmount: integer().notNull().default(0),
    paidAmounts: text({ mode: 'json' }).$type<PaidAmount[]>().notNull().default([]),
    deliveryInfo: text({ mode: 'json' }).$type<DeliveryInfo>(),
    returnInfo: text({ mode: 'json' }).$type<ReturnInfo>(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    paidAt: integer({ mode: 'timestamp_ms' }),
    /** The outbox: paid orders go to the retail API, and again whenever they change. */
    syncState: text({ enum: SYNC_STATES }).notNull().default('local'),
    syncError: text(),
    syncedAt: integer({ mode: 'timestamp_ms' }),
    /** The order's id in retail, once pushed. */
    retailId: text(),
  },
  (t) => [
    uniqueIndex('orders_pos_number_key').on(t.posId, t.number),
    index('orders_pos_created_idx').on(t.posId, t.createdAt),
    index('orders_sync_idx').on(t.syncState),
  ],
);

/** A line of an order. */
export const orderItems = sqliteTable(
  'order_items',
  {
    id: text().primaryKey(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: text().notNull(),
    name: text().notNull(),
    quantity: real().notNull(),
    unitPrice: integer().notNull(),
    /** The whole discount, the cashier's and the coupon's, and its percent of the line. */
    discountPercent: real().notNull().default(0),
    discount: integer().notNull().default(0),
    /** The coupon's part of it. */
    couponDiscount: integer().notNull().default(0),
    description: text(),
    position: integer().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId, t.position)],
);

/**
 * A cash-up is `new` until the cashier confirms it. `reconf`: the office deleted it in erxes and
 * sent it back, to be corrected and confirmed again.
 */
export { COVER_STATUSES };

/** A cash-up: what a cashier counted for a stretch of time, by payment type. */
export const covers = sqliteTable(
  'covers',
  {
    id: text().primaryKey(),
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    userId: text().notNull(),
    /** Who saved or confirmed it last. */
    updatedBy: text(),
    status: text({ enum: COVER_STATUSES }).notNull().default('new'),
    beginAt: integer({ mode: 'timestamp_ms' }).notNull(),
    endAt: integer({ mode: 'timestamp_ms' }).notNull(),
    description: text(),
    details: text({ mode: 'json' }).$type<CoverDetail[]>().notNull().default([]),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    syncState: text({ enum: SYNC_STATES }).notNull().default('local'),
    syncError: text(),
    /** When the hub's cleanup deleted orders it counted: its amounts can't be fetched again. */
    ordersDeletedAt: integer({ mode: 'timestamp_ms' }),
  },
  (t) => [index('covers_pos_end_idx').on(t.posId, t.endAt)],
);

/** Where a logged change was made: an order saved, the till's cart before saving, a cash-up. */
export const LOG_SOURCES = ['order', 'cart', 'cover'] as const;

export const LOG_ACTIONS = ['create', 'update', 'cancel', 'return', 'delete'] as const;

/** A change to an order, a cart or a cash-up, for admins to see who changed what and when. */
export const orderLogs = sqliteTable(
  'order_logs',
  {
    id: text().primaryKey(),
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    source: text({ enum: LOG_SOURCES }).notNull(),
    action: text({ enum: LOG_ACTIONS }).notNull(),
    orderId: text(),
    orderNumber: text(),
    coverId: text(),
    /** The till's cart a cart change was made in: `order:<id>` once saved. */
    cartId: text(),
    userId: text().notNull(),
    changes: text({ mode: 'json' }).$type<LogChange[]>().notNull().default([]),
    occurredAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('order_logs_pos_time_idx').on(t.posId, t.occurredAt),
    index('order_logs_order_idx').on(t.orderId),
  ],
);

export const RECEIPT_KINDS = ['put', 'return'] as const;

export const RECEIPT_STATUSES = ['pending', 'success', 'failed'] as const;

/**
 * An eBarimt receipt the hub issued at the shop's PosAPI for a paid order, or its return.
 * Amounts are in minor units. Pushed with its order; a failed one waits for the cashier to send it
 * again from history.
 */
export const receipts = sqliteTable(
  'receipts',
  {
    id: text().primaryKey(),
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    kind: text({ enum: RECEIPT_KINDS }).notNull(),
    status: text({ enum: RECEIPT_STATUSES }).notNull().default('pending'),
    /** Core's eBarimt config whose PosAPI it went to; its return goes the same way. */
    ebarimtId: text(),
    /** A return: the receipt it gives back. */
    returnOfId: text(),
    type: text({ enum: ['B2C_RECEIPT', 'B2B_RECEIPT'] }),
    /** The company's registration number the cashier gave, looked up for its tax number. */
    registerNumber: text(),
    customerTin: text(),
    customerName: text(),
    /** The buyer's eBarimt consumer number, 8 digits. */
    consumerNo: text(),
    totalAmount: integer().notNull().default(0),
    totalVat: integer().notNull().default(0),
    totalCityTax: integer().notNull().default(0),
    /** PosAPI's id and date, which a return needs. */
    billId: text(),
    billDate: text(),
    lottery: text(),
    qrData: text(),
    error: text(),
    request: text({ mode: 'json' }).$type<Record<string, unknown>>(),
    response: text({ mode: 'json' }).$type<unknown>(),
    /**
     * When it last went out to PosAPI with its answer not known: a failed one with it may have been
     * issued, one without it never was.
     */
    sentAt: integer({ mode: 'timestamp_ms' }),
    /** Returned, or never issued before its order was: no longer counts. */
    inactiveAt: integer({ mode: 'timestamp_ms' }),
    createdBy: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('receipts_order_idx').on(t.orderId, t.createdAt)],
);

/** Core's invoice statuses. */
export const INVOICE_STATUSES = [
  'pending',
  'paid',
  'cancelled',
  'expired',
  'failed',
  'refunded',
] as const;

/**
 * An online payment for an unpaid order: core's invoice through one of the POS's gateways. Once
 * paid, its amount is a payment on the order (`paidAmounts`, the gateway's key as its type).
 */
export const invoices = sqliteTable(
  'invoices',
  {
    /** Core's id. */
    id: text().primaryKey(),
    posId: text()
      .notNull()
      .references(() => poses.id, { onDelete: 'cascade' }),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    gatewayId: text().notNull(),
    amount: integer().notNull(),
    status: text({ enum: INVOICE_STATUSES }).notNull().default('pending'),
    /** The QR and links the payer opens. */
    payment: text({ mode: 'json' }).$type<TillInvoice['payment']>().notNull(),
    createdBy: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('invoices_order_idx').on(t.orderId)],
);
