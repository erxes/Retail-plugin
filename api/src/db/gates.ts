import { index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const GATE_NAME_KEY = 'retail_gates_org_warehouse_name_key';

/**
 * A warehouse's picking zone («хаалга»): the keeper who picks the goods placed there. It holds no
 * stock of its own: the warehouse's branch and department do. An archived gate takes no new goods
 * or lists; its history stays.
 */
export const gates = table(
  'gates',
  {
    id: id(),
    orgId: text().notNull(),
    warehouseBranchId: text().notNull(),
    name: text().notNull(),
    code: text(),
    keeperId: text(),
    position: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    /** Who last changed it: a new keeper takes over its open lists. */
    updatedBy: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(GATE_NAME_KEY).on(t.orgId, t.warehouseBranchId, t.name),
    index('retail_gates_org_keeper_idx').on(t.orgId, t.keeperId),
  ],
);
