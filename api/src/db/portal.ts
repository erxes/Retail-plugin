import { foreignKey, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { b2bStores } from './b2b.ts';
import { id, table } from './table.ts';

export const b2bPortals = table(
  'b2b_portals',
  {
    id: text().primaryKey(),
    orgId: text().notNull(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('retail_b2b_portals_org_id_key').on(t.orgId, t.id)],
);

export const b2bAccess = table(
  'b2b_access',
  {
    id: id(),
    orgId: text().notNull(),
    portalId: text().notNull(),
    storeId: text().notNull(),
    customerId: text().notNull(),
    role: text({ enum: ['owner', 'staff'] }).notNull(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('retail_b2b_access_org_portal_store_customer_key').on(
      t.orgId,
      t.portalId,
      t.storeId,
      t.customerId,
    ),
    index('retail_b2b_access_org_portal_customer_idx').on(t.orgId, t.portalId, t.customerId),
    foreignKey({
      name: 'retail_b2b_access_portal_fk',
      columns: [t.orgId, t.portalId],
      foreignColumns: [b2bPortals.orgId, b2bPortals.id],
    }),
    foreignKey({
      name: 'retail_b2b_access_store_fk',
      columns: [t.orgId, t.storeId],
      foreignColumns: [b2bStores.orgId, b2bStores.id],
    }).onDelete('cascade'),
  ],
);
