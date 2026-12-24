import { bigint, boolean, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';
import { vehicles } from './vehicles.ts';

export const ZONE_CODE_KEY = 'retail_zones_org_code_key';

export const zones = table(
  'zones',
  {
    id: id(),
    orgId: text().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    branchId: text(),
    vehicleId: text().references(() => vehicles.id, { onDelete: 'set null' }),
    managerId: text(),
    driverId: text(),
    deliveryDays: integer().array().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(ZONE_CODE_KEY).on(t.orgId, t.code)],
);

export const STORE_STATUSES = ['pending', 'active', 'rejected', 'blocked'] as const;

export const CREDIT_DAYS = [0, 14, 30, 45] as const;

export const STORE_COMPANY_KEY = 'retail_b2b_stores_org_company_key';

export const b2bStores = table(
  'b2b_stores',
  {
    id: id(),
    orgId: text().notNull(),
    companyId: text().notNull(),
    registerNumber: text().notNull().default(''),
    zoneId: text().references(() => zones.id, { onDelete: 'set null' }),
    address: text().notNull().default(''),
    status: text({ enum: STORE_STATUSES }).notNull().default('pending'),
    requestedCreditLimit: bigint({ mode: 'number' }).notNull().default(0),
    creditLimit: bigint({ mode: 'number' }).notNull().default(0),
    creditDays: integer().notNull().default(0),
    alcoholLicensed: boolean().notNull().default(false),
    note: text().notNull().default(''),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(STORE_COMPANY_KEY).on(t.orgId, t.companyId),
    uniqueIndex('retail_b2b_stores_org_id_key').on(t.orgId, t.id),
    index('retail_b2b_stores_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    index('retail_b2b_stores_org_zone_idx').on(t.orgId, t.zoneId),
  ],
);

export const SETTINGS_ORG_KEY = 'retail_settings_org_key';

export const settings = table(
  'settings',
  {
    id: id(),
    orgId: text().notNull(),
    // Retired: nothing ever waited for both; kept in the table, read by nothing.
    requireTwoPartyReceipt: boolean().notNull().default(true),
    blockOverdueCredit: boolean().notNull().default(true),
    creditAuditMode: boolean().notNull().default(false),
    spendPerPoint: bigint({ mode: 'number' }).notNull().default(0),
    pointValue: bigint({ mode: 'number' }).notNull().default(0),
    ebarimt: boolean().notNull().default(false),
    updatedBy: text(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(SETTINGS_ORG_KEY).on(t.orgId)],
);
