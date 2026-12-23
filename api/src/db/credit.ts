import { bigint, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { companies } from './contacts.ts';
import { id, table } from './table.ts';

export const CREDIT_REASONS = ['charge', 'repayment', 'return', 'adjustment'] as const;

export const REPAYMENT_METHODS = ['cash', 'bank', 'card', 'other'] as const;

export const CREDIT_ORDER_KEY = 'retail_credit_moves_org_order_key';

export const CREDIT_RETURN_KEY = 'retail_credit_moves_org_return_key';

/** A payment taken on delivery pays the debt back once. */
export const CREDIT_PAYMENT_KEY = 'retail_credit_moves_org_payment_key';

export const creditMoves = table(
  'credit_moves',
  {
    id: id(),
    orgId: text().notNull(),
    companyId: text()
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    reason: text({ enum: CREDIT_REASONS }).notNull(),
    amount: bigint({ mode: 'number' }).notNull(),
    orderId: text(),
    returnId: text(),
    paymentId: text(),
    dueAt: timestamp({ withTimezone: true }),
    method: text({ enum: REPAYMENT_METHODS }),
    note: text().notNull().default(''),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('retail_credit_moves_org_company_idx').on(t.orgId, t.companyId, t.occurredAt.desc()),
    index('retail_credit_moves_org_occurred_idx').on(t.orgId, t.occurredAt.desc(), t.id.desc()),
    uniqueIndex(CREDIT_ORDER_KEY).on(t.orgId, t.orderId),
    uniqueIndex(CREDIT_RETURN_KEY).on(t.orgId, t.returnId),
    uniqueIndex(CREDIT_PAYMENT_KEY).on(t.orgId, t.paymentId),
  ],
);
