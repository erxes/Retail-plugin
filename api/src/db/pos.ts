import { boolean, index, integer, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, table } from './table.ts';
import { COVER_STATUSES, type CoverDetail, type PaymentType, TILL_ORDER_TYPES } from './till.ts';

export const POS_BRANCH_KEY = 'retail_pos_org_branch_key';

/**
 * A store's tills: the POS hub in the store sells as it says, offline too, and pushes its paid
 * orders and cash-ups back. One per store.
 */
export const pos = table(
  'pos',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    /** The store it sells from: a paid order's goods leave its stock. */
    branchId: text().notNull(),
    adminIds: text().array().notNull().default([]),
    cashierIds: text().array().notNull().default([]),
    /** Ways it takes money besides cash: card, transfer; the online ones go through `gatewayIds`. */
    paymentTypes: jsonb().$type<PaymentType[]>().notNull().default([]),
    gatewayIds: text().array().notNull().default([]),
    allowTypes: text({ enum: TILL_ORDER_TYPES }).array().notNull().default(['take']),
    beginNumber: text(),
    maxSkipNumber: integer(),
    banFractions: boolean().notNull().default(false),
    showRemainder: boolean().notNull().default(true),
    checkRemainder: boolean().notNull().default(false),
    /** Paid orders get an eBarimt receipt from core's config (`ebarimtId`, else its default). */
    issueEbarimt: boolean().notNull().default(false),
    ebarimtId: text(),
    orderPassword: text(),
    /** The most a cashier, or an admin, takes off an order, in percent; 0: none. */
    cashierDiscountLimit: integer().notNull().default(0),
    adminDiscountLimit: integer().notNull().default(0),
    cashierSeesReport: boolean().notNull().default(false),
    lastSyncedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(POS_BRANCH_KEY).on(t.orgId, t.branchId)],
);

/**
 * Which POS a hub's token opens. No org_id: the hub's request names no organisation, so this is
 * how it is found. Only the token's SHA-256 is kept.
 */
export const posTokens = table(
  'pos_tokens',
  {
    tokenHash: text().primaryKey(),
    posOrgId: text().notNull(),
    posId: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('retail_pos_tokens_pos_key').on(t.posOrgId, t.posId)],
);

export const POS_PASSWORD_KEY = 'retail_pos_passwords_org_user_key';

/** A team member's till password: the till checks a sign-in against its hash, offline too. */
export const posPasswords = table(
  'pos_passwords',
  {
    id: id(),
    orgId: text().notNull(),
    userId: text().notNull(),
    passwordHash: text().notNull(),
    updatedBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex(POS_PASSWORD_KEY).on(t.orgId, t.userId)],
);

export const POS_COVER_KEY = 'retail_pos_covers_org_pos_hub_key';

/**
 * A cash-up a cashier confirmed at a till: what they counted of each payment type against what
 * their orders took. `sentBackAt`: the office sent it back to count again.
 */
export const posCovers = table(
  'pos_covers',
  {
    id: id(),
    orgId: text().notNull(),
    posId: text().notNull(),
    /** The hub's own id for it: sent again, it updates the same one. */
    hubId: text().notNull(),
    userId: text(),
    status: text({ enum: COVER_STATUSES }).notNull().default('new'),
    beginAt: timestamp({ withTimezone: true }),
    endAt: timestamp({ withTimezone: true }),
    description: text(),
    details: jsonb().$type<CoverDetail[]>().notNull().default([]),
    sentBackAt: timestamp({ withTimezone: true }),
    sentBackBy: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(POS_COVER_KEY).on(t.orgId, t.posId, t.hubId),
    index('retail_pos_covers_org_end_idx').on(t.orgId, t.endAt.desc()),
  ],
);
