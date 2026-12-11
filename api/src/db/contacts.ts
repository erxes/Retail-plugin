import { index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { id, table } from './table.ts';

export const CONTACT_STATUSES = ['active', 'archived'] as const;

export const COMPANY_REGISTER_KEY = 'retail_companies_org_register_key';

export const CUSTOMER_PHONE_KEY = 'retail_customers_org_phone_key';

export const companies = table(
  'companies',
  {
    id: id(),
    orgId: text().notNull(),
    primaryName: text().notNull(),
    registerNumber: text(),
    primaryPhone: text(),
    primaryEmail: text(),
    avatarUrl: text(),
    address: text().notNull().default(''),
    note: text().notNull().default(''),
    status: text({ enum: CONTACT_STATUSES }).notNull().default('active'),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_companies_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(COMPANY_REGISTER_KEY)
      .on(t.orgId, t.registerNumber)
      .where(sql`${t.registerNumber} is not null`),
  ],
);

export const customers = table(
  'customers',
  {
    id: id(),
    orgId: text().notNull(),
    firstName: text().notNull(),
    middleName: text(),
    lastName: text(),
    primaryPhone: text(),
    primaryEmail: text(),
    avatarUrl: text(),
    companyId: text().references(() => companies.id, { onDelete: 'set null' }),
    note: text().notNull().default(''),
    status: text({ enum: CONTACT_STATUSES }).notNull().default('active'),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_customers_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(CUSTOMER_PHONE_KEY)
      .on(t.orgId, t.primaryPhone)
      .where(sql`${t.primaryPhone} is not null`),
    index('retail_customers_org_company_idx').on(t.orgId, t.companyId),
  ],
);
