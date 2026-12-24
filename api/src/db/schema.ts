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
import { companies } from './contacts.ts';
import { id, table } from './table.ts';

export const STOCK_KINDS = [
  'receipt',
  'issue',
  'transfer',
  'adjustment',
  'count',
  'correction',
] as const;

export const STOCK_STATUSES = ['draft', 'posted'] as const;

export const NUMBER_SERIES = [
  ...STOCK_KINDS,
  'pos_order',
  'rep_order',
  'portal_order',
  'transfer_order',
  'return',
  'trip',
] as const;

const DOCUMENT_NUMBER_INDEX = 'retail_stock_documents_org_number_key';

const LINE_PRODUCT_LOT_KEY = 'retail_stock_lines_document_product_lot_key';

const quantity = () => numeric({ precision: 18, scale: 3, mode: 'number' });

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
    /** The department whose stock it moves, as the place kept it when the document began. */
    departmentId: text(),
    toBranchId: text(),
    toDepartmentId: text(),
    /** Who a receipt's goods came from. */
    supplierId: text().references(() => companies.id, { onDelete: 'restrict' }),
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
    index('retail_stock_documents_org_supplier_idx').on(t.orgId, t.supplierId),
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
    sourceBranchId: text(),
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
  PRODUCT_TERMS_KEY,
  productCategories,
  products,
  productTerms,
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
  ORDER_CLIENT_KEY,
  ORDER_KINDS,
  ORDER_NUMBER_KEY,
  ORDER_KEPT,
  ORDER_SHIPPED,
  ORDER_STATUSES,
  orderLines,
  orders,
  PAYMENTS,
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
  CREDIT_PAYMENT_KEY,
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

export { NOTE_CLIENT_KEY, NOTE_KINDS, notes } from './notes.ts';

export {
  BUYER_TYPES,
  ebarimtReceipts,
  RECEIPT_KEY,
  RECEIPT_KINDS,
  RECEIPT_STATUSES,
} from './ebarimt.ts';

export {
  DeliveryPaymentType,
  PLACE_BRANCH_KEY,
  PLACE_KINDS,
  PRODUCT_PLACE_KEY,
  places,
  productPlaces,
} from './places.ts';

export { GATE_NAME_KEY, gates } from './gates.ts';

export {
  PICK_LIST_GATE_ID_KEY,
  PICK_LIST_GATE_KEY,
  PICK_STATUSES,
  pickLines,
  pickLists,
} from './fulfilment.ts';

export { REP_USER_KEY, reps } from './reps.ts';

export { VEHICLE_PLATE_KEY, vehicles } from './vehicles.ts';

export {
  FAIL_REASONS,
  TRIP_NUMBER_KEY,
  TRIP_OPEN,
  TRIP_STATUSES,
  TRIP_STOP_ORDER_KEY,
  tripStops,
  trips,
} from './trips.ts';

export {
  HANDOVER_CLIENT_KEY,
  HANDOVER_KINDS,
  orderPayments,
  PAYMENT_METHODS,
  PAYMENT_REFERENCE_KEY,
  PAYMENT_STATUSES,
  tripHandovers,
} from './payments.ts';

export {
  PURCHASE_STATUSES,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRejections,
  REJECT_REASONS,
} from './purchases.ts';

export {
  pos,
  POS_BRANCH_KEY,
  POS_COVER_KEY,
  POS_PASSWORD_KEY,
  posCovers,
  posDevices,
  posPasswords,
  posSetupCodes,
  posTokens,
} from './pos.ts';
