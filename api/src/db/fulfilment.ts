import { index, integer, numeric, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orderLines, orders } from './selling.ts';
import { id, table } from './table.ts';

export const PICK_STATUSES = ['open', 'picking', 'done'] as const;

const quantity = () => numeric({ precision: 18, scale: 3, mode: 'number' });

export const PICK_LIST_GATE_KEY = 'retail_pick_lists_order_gate_key';

export const pickLists = table(
  'pick_lists',
  {
    id: id(),
    orgId: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    gateBranchId: text().notNull(),
    status: text({ enum: PICK_STATUSES }).notNull().default('open'),
    pickerId: text(),
    startedAt: timestamp({ withTimezone: true }),
    doneAt: timestamp({ withTimezone: true }),
    packages: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(PICK_LIST_GATE_KEY).on(t.orderId, t.gateBranchId),
    index('retail_pick_lists_org_gate_idx').on(t.orgId, t.gateBranchId, t.status),
  ],
);

export const pickLines = table(
  'pick_lines',
  {
    id: id(),
    orgId: text().notNull(),
    pickListId: text()
      .notNull()
      .references(() => pickLists.id, { onDelete: 'cascade' }),
    orderLineId: text()
      .notNull()
      .references(() => orderLines.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    productId: text().notNull(),
    quantity: quantity().notNull(),
    pickedQuantity: quantity(),
  },
  (t) => [
    uniqueIndex('retail_pick_lines_list_order_line_key').on(t.pickListId, t.orderLineId),
    index('retail_pick_lines_order_line_idx').on(t.orderLineId),
  ],
);
