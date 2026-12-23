import { boolean, index, integer, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { gates } from './gates.ts';
import { AIMAGS } from './regions.ts';
import { id, table } from './table.ts';

/** `gate` is retired: a gate was a branch under its warehouse; it is a `retail_gates` row now. */
export const PLACE_KINDS = ['warehouse', 'store', 'gate'] as const;

export const PLACE_BRANCH_KEY = 'retail_places_org_branch_key';

/** A way a place takes money on delivery besides cash, points and credit: a bank transfer. */
export const DeliveryPaymentType = z.object({
  type: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9_-]+$/),
  title: z.string().trim().min(1).max(100),
});

export type DeliveryPaymentType = z.infer<typeof DeliveryPaymentType>;

/**
 * Retail's settings of a core branch: what it is for, the department whose stock it keeps there,
 * where it stands, and where it asks goods from first. Its name, code and address are core's.
 */
export const places = table(
  'places',
  {
    id: id(),
    orgId: text().notNull(),
    branchId: text().notNull(),
    kind: text({ enum: PLACE_KINDS }).notNull(),
    /** The department whose stock the place keeps at its branch; core keys stock by both. */
    departmentId: text(),
    // Retired with the `gate` kind: a gate's warehouse.
    parentBranchId: text(),
    /** Who picks a warehouse's general list: its goods at no gate, or all of them with none. */
    keeperId: text(),
    position: integer().notNull().default(0),
    posEnabled: boolean().notNull().default(false),
    portalEnabled: boolean().notNull().default(false),
    /** The warehouse it asks goods from first; another one may be picked on the request. */
    sourceBranchId: text(),
    aimag: text({ enum: AIMAGS }),
    address: text(),
    paymentTypes: jsonb().$type<DeliveryPaymentType[]>().notNull().default([]),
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

/** The gate a product is picked at in a warehouse: one per warehouse, none puts it on the general list. */
export const productPlaces = table(
  'product_places',
  {
    id: id(),
    orgId: text().notNull(),
    warehouseBranchId: text().notNull(),
    productId: text().notNull(),
    // Retired: the gate as a branch.
    gateBranchId: text(),
    gateId: text().references(() => gates.id, { onDelete: 'restrict' }),
    updatedBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(PRODUCT_PLACE_KEY).on(t.orgId, t.warehouseBranchId, t.productId),
    index('retail_product_places_org_gate_idx').on(t.orgId, t.gateBranchId),
    index('retail_product_places_org_gate_id_idx').on(t.orgId, t.gateId),
  ],
);
