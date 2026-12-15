import { boolean, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { products } from './products.ts';
import { AIMAGS } from './regions.ts';
import { id, table } from './table.ts';

export const PLACE_KINDS = ['warehouse', 'store', 'gate'] as const;

export const PLACE_BRANCH_KEY = 'retail_places_org_branch_key';

export const places = table(
  'places',
  {
    id: id(),
    orgId: text().notNull(),
    branchId: text().notNull(),
    kind: text({ enum: PLACE_KINDS }).notNull(),
    parentBranchId: text(),
    keeperId: text(),
    position: integer().notNull().default(0),
    posEnabled: boolean().notNull().default(false),
    portalEnabled: boolean().notNull().default(false),
    sourceBranchId: text(),
    aimag: text({ enum: AIMAGS }),
    address: text(),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(PLACE_BRANCH_KEY).on(t.orgId, t.branchId),
    index('retail_places_org_parent_idx').on(t.orgId, t.parentBranchId),
  ],
);

export const PRODUCT_PLACE_KEY = 'retail_product_places_org_warehouse_product_key';

export const productPlaces = table(
  'product_places',
  {
    id: id(),
    orgId: text().notNull(),
    warehouseBranchId: text().notNull(),
    productId: text()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    gateBranchId: text().notNull(),
    updatedBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(PRODUCT_PLACE_KEY).on(t.orgId, t.warehouseBranchId, t.productId),
    index('retail_product_places_org_gate_idx').on(t.orgId, t.gateBranchId),
  ],
);
