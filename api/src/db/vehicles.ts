import { boolean, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const VEHICLE_PLATE_KEY = 'retail_vehicles_org_plate_key';

export const vehicles = table(
  'vehicles',
  {
    id: id(),
    orgId: text().notNull(),
    plate: text().notNull(),
    name: text().notNull().default(''),
    capacityKg: integer().notNull(),
    driverId: text(),
    branchId: text().notNull(),
    active: boolean().notNull().default(true),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(VEHICLE_PLATE_KEY).on(t.orgId, t.plate),
    index('retail_vehicles_org_branch_idx').on(t.orgId, t.branchId),
  ],
);
