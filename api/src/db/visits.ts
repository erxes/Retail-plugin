import { boolean, index, integer, text, timestamp } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const VISIT_STATUSES = ['planned', 'in_progress', 'done', 'missed'] as const;

export const storeVisits = table(
  'store_visits',
  {
    id: id(),
    orgId: text().notNull(),
    storeId: text().notNull(),
    assignedTo: text().notNull(),
    plannedAt: timestamp({ withTimezone: true }).notNull(),
    status: text({ enum: VISIT_STATUSES }).notNull().default('planned'),
    checkedInAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    note: text().notNull().default(''),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_store_visits_org_planned_idx').on(t.orgId, t.plannedAt.desc(), t.id.desc()),
    index('retail_store_visits_org_assigned_idx').on(t.orgId, t.assignedTo, t.plannedAt),
  ],
);

export const visitChecks = table(
  'visit_checks',
  {
    id: id(),
    orgId: text().notNull(),
    visitId: text()
      .notNull()
      .references(() => storeVisits.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    label: text().notNull(),
    done: boolean().notNull().default(false),
    note: text().notNull().default(''),
  },
  (t) => [index('retail_visit_checks_visit_idx').on(t.visitId, t.position)],
);
