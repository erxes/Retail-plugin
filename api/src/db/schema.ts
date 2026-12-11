import {
  index,
  integer,
  numeric,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const STOCK_KINDS = ['receipt', 'issue', 'transfer', 'adjustment', 'count'] as const;

export const STOCK_STATUSES = ['draft', 'posted'] as const;

export const PURCHASE_STATUSES = ['draft', 'ordered', 'received', 'cancelled'] as const;

export const REJECT_REASONS = ['damaged', 'expired', 'wrong_item', 'other'] as const;

export const NUMBER_SERIES = [
  ...STOCK_KINDS,
  'purchase_order',
  'pos_order',
  'rep_order',
  'return',
] as const;

const DOCUMENT_NUMBER_INDEX = 'retail_stock_documents_org_number_key';

const LINE_PRODUCT_LOT_KEY = 'retail_stock_lines_document_product_lot_key';

const PURCHASE_NUMBER_INDEX = 'retail_purchase_orders_org_number_key';

const PURCHASE_LINE_PRODUCT_INDEX = 'retail_purchase_order_lines_order_product_key';

const quantity = () => numeric({ precision: 18, scale: 3, mode: 'number' });

const money = () => numeric({ precision: 18, scale: 2, mode: 'number' });

const unitCost = () => numeric({ precision: 18, scale: 6, mode: 'number' });

export const stockDocuments = table(
  'stock_documents',
  {
    id: id(),
    orgId: text().notNull(),
    number: text().notNull(),
    kind: text({ enum: STOCK_KINDS }).notNull(),
    status: text({ enum: STOCK_STATUSES }).notNull().default('draft'),
    branchId: text().notNull(),
    toBranchId: text(),
    documentDate: timestamp({ withTimezone: true }).notNull().defaultNow(),
    note: text().notNull().default(''),
    referenceType: text(),
    referenceId: text(),
    createdBy: text().notNull(),
    postedBy: text(),
    postedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_stock_documents_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(DOCUMENT_NUMBER_INDEX).on(t.orgId, t.number),
    index('retail_stock_documents_org_reference_idx').on(t.orgId, t.referenceType, t.referenceId),
  ],
);

export const stockLines = table(
  'stock_lines',
  {
    id: id(),
    orgId: text().notNull(),
    documentId: text()
      .notNull()
      .references(() => stockDocuments.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    productId: text().notNull(),
    quantity: quantity().notNull(),
    unitCost: unitCost().notNull().default(0),
    systemQuantity: quantity(),
    lotNumber: text(),
    expiresAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique(LINE_PRODUCT_LOT_KEY).on(t.documentId, t.productId, t.lotNumber).nullsNotDistinct(),
  ],
);

export const stockMoves = table(
  'stock_moves',
  {
    id: id(),
    orgId: text().notNull(),
    documentId: text()
      .notNull()
      .references(() => stockDocuments.id),
    productId: text().notNull(),
    branchId: text().notNull(),
    quantity: quantity().notNull(),
    unitCost: unitCost().notNull().default(0),
    lotNumber: text(),
    expiresAt: timestamp({ withTimezone: true }),
    movedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    index('retail_stock_moves_org_product_branch_idx').on(t.orgId, t.productId, t.branchId),
    index('retail_stock_moves_org_moved_idx').on(t.orgId, t.movedAt.desc()),
    index('retail_stock_moves_document_idx').on(t.documentId),
  ],
);

export const documentCounters = table(
  'document_counters',
  {
    orgId: text().notNull(),
    kind: text({ enum: NUMBER_SERIES }).notNull(),
    last: integer().notNull().default(0),
  },
  (t) => [primaryKey({ name: 'retail_document_counters_pkey', columns: [t.orgId, t.kind] })],
);

export const purchaseOrders = table(
  'purchase_orders',
  {
    id: id(),
    orgId: text().notNull(),
    number: text().notNull(),
    status: text({ enum: PURCHASE_STATUSES }).notNull().default('draft'),
    supplierId: text().notNull(),
    branchId: text().notNull(),
    expectedAt: timestamp({ withTimezone: true }),
    note: text().notNull().default(''),
    createdBy: text().notNull(),
    orderedBy: text(),
    orderedAt: timestamp({ withTimezone: true }),
    receivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_purchase_orders_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(PURCHASE_NUMBER_INDEX).on(t.orgId, t.number),
  ],
);

export const purchaseOrderLines = table(
  'purchase_order_lines',
  {
    id: id(),
    orgId: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    productId: text().notNull(),
    quantity: quantity().notNull(),
    unitCost: money().notNull().default(0),
    receivedQuantity: quantity().notNull().default(0),
    rejectedQuantity: quantity().notNull().default(0),
    rejectReason: text({ enum: REJECT_REASONS }),
  },
  (t) => [uniqueIndex(PURCHASE_LINE_PRODUCT_INDEX).on(t.orderId, t.productId)],
);

export const purchaseRejections = table(
  'purchase_rejections',
  {
    id: id(),
    orgId: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    productId: text().notNull(),
    quantity: quantity().notNull(),
    reason: text({ enum: REJECT_REASONS }).notNull(),
    note: text().notNull().default(''),
    rejectedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdBy: text().notNull(),
  },
  (t) => [index('retail_purchase_rejections_org_order_idx').on(t.orgId, t.orderId, t.rejectedAt)],
);

export const STOCK_LEVEL_KEY = 'retail_stock_levels_org_product_branch_key';

export const stockLevels = table(
  'stock_levels',
  {
    id: id(),
    orgId: text().notNull(),
    productId: text().notNull(),
    branchId: text().notNull(),
    minQuantity: quantity().notNull(),
    maxQuantity: quantity().notNull(),
    supplierId: text(),
    updatedBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(STOCK_LEVEL_KEY).on(t.orgId, t.productId, t.branchId)],
);

export const stockReservations = table(
  'stock_reservations',
  {
    id: id(),
    orgId: text().notNull(),
    referenceType: text().notNull(),
    referenceId: text().notNull(),
    note: text().notNull().default(''),
    branchId: text().notNull(),
    productId: text().notNull(),
    quantity: quantity().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('retail_stock_reservations_org_reference_idx').on(
      t.orgId,
      t.referenceType,
      t.referenceId,
    ),
    index('retail_stock_reservations_org_product_branch_idx').on(t.orgId, t.productId, t.branchId),
  ],
);

export { storeVisits, VISIT_STATUSES, visitChecks } from './visits.ts';

export {
  b2bStores,
  CREDIT_DAYS,
  settings,
  SETTINGS_ORG_KEY,
  STORE_COMPANY_KEY,
  STORE_STATUSES,
  ZONE_CODE_KEY,
  zones,
} from './b2b.ts';

export { b2bAccess, b2bPortals } from './portal.ts';

export {
  CATEGORY_CODE_KEY,
  PRODUCT_BARCODE_KEY,
  PRODUCT_CODE_KEY,
  PRODUCT_STATUSES,
  PRODUCT_UNITS,
  productCategories,
  products,
} from './products.ts';

export {
  COMPANY_REGISTER_KEY,
  companies,
  CONTACT_STATUSES,
  CUSTOMER_PHONE_KEY,
  customers,
} from './contacts.ts';

export {
  BILL_TYPES,
  ORDER_KINDS,
  ORDER_NUMBER_KEY,
  ORDER_STATUSES,
  orderLines,
  orders,
  PRICE_ITEM_KEY,
  PRICE_LIST_STATUSES,
  priceListItems,
  priceLists,
} from './selling.ts';

export {
  COUPON_CODE_KEY,
  COUPON_KINDS,
  COUPON_STATUSES,
  coupons,
  POINT_REASONS,
  pointMoves,
  VOUCHER_CODE_KEY,
  VOUCHER_STATUSES,
  vouchers,
} from './loyalty.ts';

export {
  CREDIT_ORDER_KEY,
  CREDIT_REASONS,
  CREDIT_RETURN_KEY,
  creditMoves,
  REPAYMENT_METHODS,
} from './credit.ts';

export { AIMAGS, BRANCH_REGION_KEY, branchRegions } from './regions.ts';

export {
  REFUND_METHODS,
  RETURN_LINE_KEY,
  RETURN_NUMBER_KEY,
  RETURN_REASONS,
  RETURN_STATUSES,
  returnLines,
  returns,
} from './returns.ts';

export { INSIGHT_DISMISSAL_KEY, insightDismissals } from './insights.ts';

export {
  BUYER_TYPES,
  ebarimtReceipts,
  RECEIPT_KEY,
  RECEIPT_KINDS,
  RECEIPT_STATUSES,
} from './ebarimt.ts';
