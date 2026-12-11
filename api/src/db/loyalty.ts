import { bigint, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { customers } from './contacts.ts';
import { id, table } from './table.ts';

export const COUPON_KINDS = ['percent', 'amount'] as const;

export const COUPON_STATUSES = ['active', 'archived'] as const;

export const VOUCHER_STATUSES = ['issued', 'void'] as const;

export const POINT_REASONS = ['earned', 'spent', 'returned', 'adjusted'] as const;

export const COUPON_CODE_KEY = 'retail_coupons_org_code_key';

export const VOUCHER_CODE_KEY = 'retail_vouchers_org_code_key';

const minor = () => bigint({ mode: 'number' });

export const coupons = table(
  'coupons',
  {
    id: id(),
    orgId: text().notNull(),
    code: text().notNull(),
    name: text().notNull().default(''),
    kind: text({ enum: COUPON_KINDS }).notNull(),
    value: minor().notNull(),
    minTotal: minor().notNull().default(0),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    usageLimit: integer(),
    status: text({ enum: COUPON_STATUSES }).notNull().default('active'),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(COUPON_CODE_KEY).on(t.orgId, t.code),
    index('retail_coupons_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
  ],
);

export const vouchers = table(
  'vouchers',
  {
    id: id(),
    orgId: text().notNull(),
    code: text().notNull(),
    amount: minor().notNull(),
    customerId: text().references(() => customers.id, { onDelete: 'set null' }),
    expiresAt: timestamp({ withTimezone: true }),
    status: text({ enum: VOUCHER_STATUSES }).notNull().default('issued'),
    note: text().notNull().default(''),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(VOUCHER_CODE_KEY).on(t.orgId, t.code),
    index('retail_vouchers_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
  ],
);

export const pointMoves = table(
  'point_moves',
  {
    id: id(),
    orgId: text().notNull(),
    customerId: text()
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    orderId: text(),
    returnId: text(),
    reason: text({ enum: POINT_REASONS }).notNull(),
    points: integer().notNull(),
    note: text().notNull().default(''),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('retail_point_moves_org_customer_idx').on(t.orgId, t.customerId, t.createdAt.desc()),
    index('retail_point_moves_order_idx').on(t.orderId),
  ],
);
