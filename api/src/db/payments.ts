import { sql } from 'drizzle-orm';
import { bigint, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orders } from './selling.ts';
import { id, table } from './table.ts';
import { trips } from './trips.ts';

/**
 * How a delivered order was paid, as at a till: cash the driver took, a transfer to one of the
 * place's accounts, the customer's points, or what the shop leaves on credit.
 */
export const PAYMENT_METHODS = ['cash', 'transfer', 'points', 'credit'] as const;

/**
 * `planned` is how the order means to pay before it is delivered; `pending` a transfer not yet
 * seen in the account; `confirmed` money that came in, or credit and points that were taken;
 * `rejected` a transfer that never came in: the shop still owes it.
 */
export const PAYMENT_STATUSES = ['planned', 'pending', 'confirmed', 'rejected'] as const;

/** A bank's transaction is one payment, however often it is sent. */
export const PAYMENT_REFERENCE_KEY = 'retail_order_payments_org_type_reference_key';

export const orderPayments = table(
  'order_payments',
  {
    id: id(),
    orgId: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    method: text({ enum: PAYMENT_METHODS }).notNull(),
    /** The place's payment type a transfer went to (`khanbank`); null for the others. */
    type: text(),
    title: text().notNull().default(''),
    amount: bigint({ mode: 'number' }).notNull(),
    status: text({ enum: PAYMENT_STATUSES }).notNull(),
    /** The bank's transaction number, once a transfer is matched to the account. */
    reference: text(),
    /** The trip whose driver took it: its cash is what they hand over. */
    tripId: text().references(() => trips.id, { onDelete: 'set null' }),
    confirmedBy: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('retail_order_payments_org_order_idx').on(t.orgId, t.orderId),
    index('retail_order_payments_org_trip_idx').on(t.orgId, t.tripId),
    uniqueIndex(PAYMENT_REFERENCE_KEY)
      .on(t.orgId, t.type, t.reference)
      .where(sql`reference is not null`),
  ],
);

/** What a trip's driver handed over: cash counted, or a shortfall someone allowed to write off. */
export const HANDOVER_KINDS = ['cash', 'writeoff'] as const;

/** A count sent again from the same device is one count. */
export const HANDOVER_CLIENT_KEY = 'retail_trip_handovers_org_creator_client_key';

export const tripHandovers = table(
  'trip_handovers',
  {
    id: id(),
    orgId: text().notNull(),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    kind: text({ enum: HANDOVER_KINDS }).notNull(),
    amount: bigint({ mode: 'number' }).notNull(),
    note: text().notNull().default(''),
    clientKey: text(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('retail_trip_handovers_org_trip_idx').on(t.orgId, t.tripId, t.createdAt),
    uniqueIndex(HANDOVER_CLIENT_KEY).on(t.orgId, t.createdBy, t.clientKey),
  ],
);
