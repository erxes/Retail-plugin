import {
  bigint,
  boolean,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { companies } from './contacts.ts';
import { id, table } from './table.ts';

export const PRODUCT_STATUSES = ['active', 'archived'] as const;

export const PRODUCT_UNITS = ['pcs', 'box', 'pack', 'bottle', 'kg', 'g', 'l', 'ml'] as const;

export const PRODUCT_CODE_KEY = 'retail_products_org_code_key';

export const PRODUCT_BARCODE_KEY = 'retail_products_org_barcode_key';

export const CATEGORY_CODE_KEY = 'retail_product_categories_org_code_key';

export const productCategories = table(
  'product_categories',
  {
    id: id(),
    orgId: text().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    parentId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(CATEGORY_CODE_KEY).on(t.orgId, t.code),
    foreignKey({
      name: 'retail_product_categories_parent_fk',
      columns: [t.parentId],
      foreignColumns: [t.id],
    }).onDelete('set null'),
  ],
);

export const products = table(
  'products',
  {
    id: id(),
    orgId: text().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    barcode: text(),
    categoryId: text().references(() => productCategories.id, { onDelete: 'set null' }),
    unit: text({ enum: PRODUCT_UNITS }).notNull().default('pcs'),
    price: bigint({ mode: 'number' }).notNull().default(0),
    currency: text().notNull().default('MNT'),
    classificationCode: text(),
    cityTax: boolean().notNull().default(false),
    weightGrams: integer(),
    packSize: integer(),
    supplierId: text().references(() => companies.id, { onDelete: 'restrict' }),
    alcohol: boolean().notNull().default(false),
    status: text({ enum: PRODUCT_STATUSES }).notNull().default('active'),
    description: text().notNull().default(''),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('retail_products_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex(PRODUCT_CODE_KEY).on(t.orgId, t.code),
    uniqueIndex(PRODUCT_BARCODE_KEY)
      .on(t.orgId, t.barcode)
      .where(sql`${t.barcode} is not null`),
    index('retail_products_org_category_idx').on(t.orgId, t.categoryId),
    index('retail_products_org_supplier_idx').on(t.orgId, t.supplierId),
  ],
);

export const PRODUCT_TERMS_KEY = 'retail_product_terms_org_product_key';

/**
 * What retail alone knows of a core product: its main supplier (a brand rep's scope), whether it
 * is alcohol, and its eBarimt city tax and classification code. Core keeps the product itself.
 */
export const productTerms = table(
  'product_terms',
  {
    id: id(),
    orgId: text().notNull(),
    productId: text().notNull(),
    supplierId: text().references(() => companies.id, { onDelete: 'restrict' }),
    alcohol: boolean().notNull().default(false),
    cityTax: boolean().notNull().default(false),
    classificationCode: text(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(PRODUCT_TERMS_KEY).on(t.orgId, t.productId),
    index('retail_product_terms_org_supplier_idx').on(t.orgId, t.supplierId),
  ],
);
