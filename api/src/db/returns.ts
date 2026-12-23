import {
  bigint,
  boolean,
  index,
  integer,
  numeric,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { orderLines, orders } from './selling.ts';
import { id, table } from './table.ts';

export const RETURN_STATUSES = ['requested', 'approved', 'received', 'rejected'] as const;

export const RETURN_REASONS = ['damaged', 'expired', 'wrong_item', 'unwanted', 'other'] as const;

export const REFUND_METHODS = ['cash', 'card', 'mobile', 'credit'] as const;

export const RETURN_NUMBER_KEY = 'retail_returns_org_number_key';

export const RETURN_LINE_KEY = 'retail_return_lines_return_order_line_key';

export const returns = table(
  'returns',
  {
    id: id(),
    orgId: text().notNull(),
    number: text().notNull(),
    status: text({ enum: RETURN_STATUSES }).notNull().default('requested'),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    refundMethod: text({ enum: REFUND_METHODS }).notNull(),
    pointsTaken: integer().notNull().default(0),
    note: text().notNull().default(''),
    rejectNote: text().notNull().default(''),
    createdBy: text().notNull(),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    receivedBy: text(),
    receivedAt: timestamp({ withTimezone: true }),
    /** When a keeper counted the goods back in; until then they are on their way back. */
    checkedBy: text(),
    checkedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_returns_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(RETURN_NUMBER_KEY).on(t.orgId, t.number),
    index('retail_returns_org_order_idx').on(t.orgId, t.orderId),
  ],
);

export const returnLines = table(
  'return_lines',
  {
    id: id(),
    orgId: text().notNull(),
    returnId: text()
      .notNull()
      .references(() => returns.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    orderLineId: text()
      .notNull()
      .references(() => orderLines.id, { onDelete: 'restrict' }),
    productId: text().notNull(),
    quantity: numeric({ precision: 18, scale: 3, mode: 'number' }).notNull(),
    reason: text({ enum: RETURN_REASONS }).notNull(),
    restock: boolean().notNull(),
    amount: bigint({ mode: 'number' }).notNull(),
    /** What the keeper put back for sale, found damaged, or found missing; null until counted. */
    restocked: numeric({ precision: 18, scale: 3, mode: 'number' }),
    damaged: numeric({ precision: 18, scale: 3, mode: 'number' }),
    missing: numeric({ precision: 18, scale: 3, mode: 'number' }),
  },
  (t) => [
    uniqueIndex(RETURN_LINE_KEY).on(t.returnId, t.orderLineId),
    index('retail_return_lines_org_order_line_idx').on(t.orgId, t.orderLineId),
  ],
);
