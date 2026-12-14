import { bigint, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const REP_USER_KEY = 'retail_reps_org_user_key';

export const reps = table(
  'reps',
  {
    id: id(),
    orgId: text().notNull(),
    userId: text().notNull(),
    branchId: text().notNull(),
    zoneIds: text().array().notNull().default([]),
    supplierIds: text().array().notNull().default([]),
    monthlyTarget: bigint({ mode: 'number' }).notNull().default(0),
    updatedBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(REP_USER_KEY).on(t.orgId, t.userId)],
);
