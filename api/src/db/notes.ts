import { index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { companies } from './contacts.ts';
import { orders } from './selling.ts';
import { id, table } from './table.ts';

/** What someone out of the office writes to it: a shop's complaint, or a question. */
export const NOTE_KINDS = ['complaint', 'question'] as const;

/** A note sent again from the same phone is one note. */
export const NOTE_CLIENT_KEY = 'retail_notes_org_creator_client_key';

export const notes = table(
  'notes',
  {
    id: id(),
    orgId: text().notNull(),
    kind: text({ enum: NOTE_KINDS }).notNull(),
    /** The place whose office answers it. */
    branchId: text().notNull(),
    orderId: text().references(() => orders.id, { onDelete: 'cascade' }),
    companyId: text().references(() => companies.id, { onDelete: 'restrict' }),
    text: text().notNull(),
    clientKey: text(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    answer: text().notNull().default(''),
    answeredBy: text(),
    answeredAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('retail_notes_org_branch_answered_idx').on(t.orgId, t.branchId, t.answeredAt),
    index('retail_notes_org_order_idx').on(t.orgId, t.orderId),
    index('retail_notes_org_company_idx').on(t.orgId, t.companyId),
    uniqueIndex(NOTE_CLIENT_KEY).on(t.orgId, t.createdBy, t.clientKey),
  ],
);
