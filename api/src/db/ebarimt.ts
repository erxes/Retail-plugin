import { bigint, index, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const RECEIPT_KINDS = ['put', 'return'] as const;

/**
 * `unanswered`: it went out to PosAPI and no answer came, yet or ever, so it may have been issued.
 * Sent again by itself it could make two of one sale.
 */
export const RECEIPT_STATUSES = [
  'pending',
  'unanswered',
  'success',
  'failed',
  'cancelled',
] as const;

export const BUYER_TYPES = ['B2C_RECEIPT', 'B2B_RECEIPT'] as const;

export const RECEIPT_KEY = 'retail_ebarimt_receipts_org_key_key';

const minor = () => bigint({ mode: 'number' });

export const ebarimtReceipts = table(
  'ebarimt_receipts',
  {
    id: id(),
    orgId: text().notNull(),
    key: text().notNull(),
    kind: text({ enum: RECEIPT_KINDS }).notNull(),
    referenceType: text().notNull(),
    referenceId: text().notNull(),
    number: text().notNull(),
    status: text({ enum: RECEIPT_STATUSES }).notNull().default('pending'),
    buyerType: text({ enum: BUYER_TYPES }),
    customerTin: text(),
    customerName: text(),
    totalAmount: minor().notNull().default(0),
    totalVat: minor().notNull().default(0),
    totalCityTax: minor().notNull().default(0),
    billId: text(),
    billDate: text(),
    lottery: text(),
    qrData: text(),
    error: text(),
    request: jsonb(),
    response: jsonb(),
    ebarimtId: text(),
    returnOfId: text(),
    replacesId: text(),
    coreReceiptId: text(),
    inactiveAt: timestamp({ withTimezone: true }),
    /** When it was last taken to be sent; none while nobody has one that still waits. */
    sentAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex(RECEIPT_KEY).on(t.orgId, t.key),
    index('retail_ebarimt_receipts_org_reference_idx').on(t.orgId, t.referenceType, t.referenceId),
    index('retail_ebarimt_receipts_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id),
  ],
);
