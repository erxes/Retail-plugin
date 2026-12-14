import { index, integer, numeric, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const PURCHASE_STATUSES = ['draft', 'ordered', 'received', 'cancelled'] as const;

export const REJECT_REASONS = ['damaged', 'expired', 'wrong_item', 'other'] as const;

const PURCHASE_NUMBER_INDEX = 'retail_purchase_orders_org_number_key';

const PURCHASE_LINE_PRODUCT_INDEX = 'retail_purchase_order_lines_order_product_key';

const quantity = () => numeric({ precision: 18, scale: 3, mode: 'number' });

const money = () => numeric({ precision: 18, scale: 2, mode: 'number' });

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
