import { text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';

export const AIMAGS = [
  'arkhangai',
  'bayan-olgii',
  'bayankhongor',
  'bulgan',
  'darkhan-uul',
  'dornod',
  'dornogovi',
  'dundgovi',
  'govi-altai',
  'govisumber',
  'khentii',
  'khovd',
  'khovsgol',
  'omnogovi',
  'orkhon',
  'ovorkhangai',
  'selenge',
  'sukhbaatar',
  'tov',
  'ulaanbaatar',
  'uvs',
  'zavkhan',
] as const;

export const BRANCH_REGION_KEY = 'retail_branch_regions_org_branch_key';

export const branchRegions = table(
  'branch_regions',
  {
    id: id(),
    orgId: text().notNull(),
    branchId: text().notNull(),
    aimag: text({ enum: AIMAGS }).notNull(),
    updatedBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(BRANCH_REGION_KEY).on(t.orgId, t.branchId)],
);
