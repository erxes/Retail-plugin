import { boolean, index, integer, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { coupons, vouchers } from './loyalty.ts';
import { id, table } from './table.ts';
import {
  COVER_STATUSES,
  type CoverDetail,
  type PaymentType,
  TILL_ORDER_TYPES,
  TILL_PLATFORMS,
} from './till.ts';

export const POS_BRANCH_KEY = 'retail_pos_org_branch_key';

/**
 * A place's tills: each device set up as one (`posDevices`) sells as this says, offline too, and
 * pushes its paid orders and cash-ups back. One per place.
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
    checkRemainder: boolean().notNull().default(true),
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
 * A device set up as one of a place's tills: a Windows till, an Android tablet, each with its own
 * token and number. One disconnected stays here, so it comes back as the same till.
 */
export const posDevices = table(
  'pos_devices',
  {
    id: id(),
    orgId: text().notNull(),
    posId: text()
      .notNull()
      .references(() => pos.id, { onDelete: 'cascade' }),
    /** The first till is 1. A till's order numbers carry it, so it never passes to another. */
    number: integer().notNull(),
    /** The device's own name for itself, made once by its app. */
    deviceKey: text().notNull(),
    platform: text({ enum: TILL_PLATFORMS }).notNull(),
    model: text().notNull(),
    version: text().notNull(),
    /** The SHA-256 of the token it signs its calls with; only the device has the token. */
    tokenHash: text().notNull(),
    /** The member whose code it was set up with. */
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** When it was last set up with a code: the first time, or again. */
    connectedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** A manager disconnected it: its token opens nothing until it is set up again. */
    disconnectedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('retail_pos_devices_org_pos_number_key').on(t.orgId, t.posId, t.number),
    uniqueIndex('retail_pos_devices_org_pos_device_key').on(t.orgId, t.posId, t.deviceKey),
    uniqueIndex('retail_pos_devices_org_token_key').on(t.orgId, t.tokenHash),
  ],
);

/**
 * The coupon and the voucher on a till's order that retail doesn't have yet: they are the order's, and
 * no other one's, until it comes or its cashier takes them off.
 */
export const posHolds = table(
  'pos_holds',
  {
    id: id(),
    orgId: text().notNull(),
    posId: text()
      .notNull()
      .references(() => pos.id, { onDelete: 'cascade' }),
    /** The till's own id for the order: the `clientKey` of the one it comes as. */
    clientKey: text().notNull(),
    couponId: text().references(() => coupons.id, { onDelete: 'restrict' }),
    voucherId: text().references(() => vouchers.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('retail_pos_holds_org_client_key').on(t.orgId, t.clientKey),
    uniqueIndex('retail_pos_holds_org_voucher_key').on(t.orgId, t.voucherId),
    index('retail_pos_holds_org_coupon_idx').on(t.orgId, t.couponId),
  ],
);

/**
 * The codes new tills are set up with, by the code's SHA-256. No org_id: a device setting up names
 * no organisation, so this is how its POS is found.
 */
export const posSetupCodes = table('pos_setup_codes', {
  codeHash: text().primaryKey(),
  posOrgId: text().notNull(),
  posId: text()
    .notNull()
    .references(() => pos.id, { onDelete: 'cascade' }),
  createdBy: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  /** The `deviceKey` it set up: no other device may use it. */
  usedBy: text(),
});

/** Retired: the one token a place's hub had, before each till got its own (`posDevices`). */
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
    /** The till it was counted at: sent back, it opens there and nowhere else. */
    deviceId: text(),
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
