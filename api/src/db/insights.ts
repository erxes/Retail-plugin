import { text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const INSIGHT_DISMISSAL_KEY = 'retail_insight_dismissals_org_user_key_key';

export const insightDismissals = table(
  'insight_dismissals',
  {
    id: id(),
    orgId: text().notNull(),
    userId: text().notNull(),
    key: text().notNull(),
    until: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex(INSIGHT_DISMISSAL_KEY).on(t.orgId, t.userId, t.key)],
);
