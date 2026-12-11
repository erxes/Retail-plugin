import { bigint, index, integer, numeric, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { companies, customers } from './contacts.ts';
import { coupons, vouchers } from './loyalty.ts';
import { products } from './products.ts';
import { id, table } from './table.ts';

export const ORDER_KINDS = ['pos', 'rep'] as const;

export const ORDER_STATUSES = ['draft', 'confirmed', 'paid', 'returned', 'cancelled'] as const;

export const BILL_TYPES = ['person', 'company'] as const;

export const PRICE_LIST_STATUSES = ['active', 'archived'] as const;

const minor = () => bigint({ mode: 'number' });

const quantity = () => numeric({ precision: 18, scale: 3, mode: 'number' });

export const ORDER_NUMBER_KEY = 'retail_orders_org_number_key';

export const orders = table(
  'orders',
  {
    id: id(),
    orgId: text().notNull(),
    number: text().notNull(),
    kind: text({ enum: ORDER_KINDS }).notNull(),
    status: text({ enum: ORDER_STATUSES }).notNull().default('draft'),
    branchId: text().notNull(),
    customerId: text().references(() => customers.id, { onDelete: 'restrict' }),
    companyId: text().references(() => companies.id, { onDelete: 'restrict' }),
    currency: text().notNull().default('MNT'),
    subtotal: minor().notNull().default(0),
    couponId: text().references(() => coupons.id, { onDelete: 'restrict' }),
    couponDiscount: minor().notNull().default(0),
    pointsSpent: integer().notNull().default(0),
    pointsDiscount: minor().notNull().default(0),
    total: minor().notNull().default(0),
    vat: minor().notNull().default(0),
    cashAmount: minor().notNull().default(0),
    cardAmount: minor().notNull().default(0),
    mobileAmount: minor().notNull().default(0),
    creditAmount: minor().notNull().default(0),
    voucherId: text().references(() => vouchers.id, { onDelete: 'restrict' }),
    voucherAmount: minor().notNull().default(0),
    billType: text({ enum: BILL_TYPES }).notNull().default('person'),
    note: text().notNull().default(''),
    createdBy: text().notNull(),
    confirmedAt: timestamp({ withTimezone: true }),
    paidAt: timestamp({ withTimezone: true }),
    closedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_orders_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(ORDER_NUMBER_KEY).on(t.orgId, t.number),
    index('retail_orders_org_paid_idx').on(t.orgId, t.paidAt),
    index('retail_orders_org_customer_idx').on(t.orgId, t.customerId),
    index('retail_orders_org_company_idx').on(t.orgId, t.companyId),
  ],
);

export const orderLines = table(
  'order_lines',
  {
    id: id(),
    orgId: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    productId: text()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: quantity().notNull(),
    unitPrice: minor().notNull(),
    discount: minor().notNull().default(0),
    amount: minor().notNull(),
  },
  (t) => [
    index('retail_order_lines_order_idx').on(t.orderId, t.position),
    index('retail_order_lines_org_product_idx').on(t.orgId, t.productId),
  ],
);

export const priceLists = table(
  'price_lists',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    branchId: text(),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    status: text({ enum: PRICE_LIST_STATUSES }).notNull().default('active'),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('retail_price_lists_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc())],
);

export const PRICE_ITEM_KEY = 'retail_price_list_items_list_product_quantity_key';

export const priceListItems = table(
  'price_list_items',
  {
    id: id(),
    orgId: text().notNull(),
    priceListId: text()
      .notNull()
      .references(() => priceLists.id, { onDelete: 'cascade' }),
    productId: text()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    minQuantity: quantity().notNull().default(1),
    price: minor().notNull(),
  },
  (t) => [
    uniqueIndex(PRICE_ITEM_KEY).on(t.priceListId, t.productId, t.minQuantity),
    index('retail_price_list_items_org_product_idx').on(t.orgId, t.productId),
  ],
);
