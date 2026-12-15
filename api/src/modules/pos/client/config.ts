import { passCoreError } from '@erxes/plugin-sdk';
import { and, asc, type Column, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import {
  pos,
  posPasswords,
  priceListItems,
  priceLists,
  productCategories,
  products,
} from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { configProblem, configsOf, pickConfig } from '#/modules/ebarimt/register.ts';
import { notFound } from '../pos.ts';
import {
  type ClientConfig,
  EbarimtTaxpayer,
  OfferedGateway,
  type TillProduct,
} from './contract.ts';

/** Which organisation and POS a hub's token opens. */
export interface PosRef {
  orgId: string;
  posId: string;
}

type Settings = typeof pos.$inferSelect;

/**
 * A fingerprint of what the till pulls: the POS, the till passwords, products, categories and
 * price lists. The hub asks for it every 30 s and pulls the config when it moved, so what is
 * saved in erxes reaches the till with no one pressing Sync.
 */
const changes = (table: PgTable, updatedAt: Column) =>
  sql`(select concat(count(*), max(${updatedAt})) from ${table})`;

const revisionOf = async (tx: Tx, posId: string) => {
  const fingerprint = sql`concat_ws('|', ${pos.updatedAt},
    ${changes(posPasswords, posPasswords.updatedAt)},
    ${changes(products, products.updatedAt)},
    ${changes(productCategories, productCategories.updatedAt)},
    ${changes(priceLists, priceLists.updatedAt)})`;

  const [row] = await tx
    .select({
      revision: sql<number>`('x' || substr(md5(${fingerprint}), 1, 7))::bit(28)::int`.mapWith(
        Number,
      ),
    })
    .from(pos)
    .where(eq(pos.id, posId));

  if (!row) throw notFound();

  return row.revision;
};

export const configRevision = ({ orgId, posId }: PosRef) =>
  withOrg(orgId, async (tx) => ({ revision: await revisionOf(tx, posId) }));

/** The store's products with their shelf prices and the open price lists' tiers for it. */
const productsOf = async (tx: Tx, branchId: string): Promise<z.input<typeof TillProduct>[]> => {
  const now = new Date();

  const sold = await tx
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      barcode: products.barcode,
      categoryId: products.categoryId,
      unit: products.unit,
      price: products.price,
      classificationCode: products.classificationCode,
      cityTax: products.cityTax,
    })
    .from(products)
    .where(eq(products.status, 'active'))
    .orderBy(asc(products.name));

  const tiers = await tx
    .select({
      productId: priceListItems.productId,
      minQuantity: priceListItems.minQuantity,
      price: priceListItems.price,
      startsAt: priceLists.startsAt,
      endsAt: priceLists.endsAt,
    })
    .from(priceListItems)
    .innerJoin(priceLists, eq(priceLists.id, priceListItems.priceListId))
    .where(
      and(
        eq(priceLists.status, 'active'),
        or(isNull(priceLists.branchId), eq(priceLists.branchId, branchId)),
        or(isNull(priceLists.endsAt), gt(priceLists.endsAt, now)),
      ),
    );

  const tiersOf = Map.groupBy(tiers, (tier) => tier.productId);

  return sold.map((product) => ({
    ...product,
    tiers: (tiersOf.get(product.id) ?? []).map(({ productId: _productId, ...tier }) => tier),
  }));
};

/** The POS's cashiers and admins with a till password, as core names them. */
const tillUsers = async (orgId: string, settings: Settings, hashes: Map<string, string>) => {
  const admins = new Set(settings.adminIds);

  const ids = [...new Set([...settings.cashierIds, ...settings.adminIds])].filter((id) =>
    hashes.has(id),
  );

  const users = await Promise.all(
    ids.map((id) =>
      core
        .forOrg(orgId)
        .users.get({ id })
        .then((user) => ({
          id,
          email: user.email,
          fullName: user.fullName ?? null,
          firstName: user.firstName ?? null,
          lastName: user.lastName ?? null,
          isAdmin: admins.has(id),
          passwordHash: hashes.get(id) ?? '',
        }))
        .catch((error: unknown) => {
          logger.warn({ err: error, orgId, userId: id }, 'a till user is unknown to core');

          return null;
        }),
    ),
  );

  return users.filter((user) => user !== null);
};

/** The eBarimt config the POS's receipts come from, when it issues them and the config is on. */
const taxpayerOf = async (orgId: string, settings: Settings) => {
  if (!settings.issueEbarimt) return null;

  const config = pickConfig(await configsOf(orgId), settings.ebarimtId);

  return config && !configProblem(config) ? EbarimtTaxpayer.parse(config) : null;
};

/** The gateways the POS offers, in its order, that core still has active. */
const gatewaysOf = async (orgId: string, settings: Settings) => {
  if (settings.gatewayIds.length === 0) return [];

  const { data } = await core.forOrg(orgId).payments.gateways().catch(passCoreError('payments'));

  const active = new Map(
    data.filter((gateway) => gateway.status === 'active').map((gateway) => [gateway.id, gateway]),
  );

  return settings.gatewayIds.flatMap((id) => {
    const gateway = active.get(id);

    return gateway ? [OfferedGateway.parse(gateway)] : [];
  });
};

/** Whether erxes can serve the till now: core answers for the POS's organisation. */
export const pingCore = async ({ orgId }: PosRef) => {
  await core.forOrg(orgId).organizations.current().catch(passCoreError('core'));

  return { ok: true };
};

/** The POS as the till reads it. */
const tillPos = (settings: Settings, revision: number) => ({
  id: settings.id,
  name: settings.name,
  branchId: settings.branchId,
  adminIds: settings.adminIds,
  cashierIds: settings.cashierIds,
  paymentTypes: settings.paymentTypes,
  allowTypes: settings.allowTypes,
  beginNumber: settings.beginNumber,
  maxSkipNumber: settings.maxSkipNumber,
  banFractions: settings.banFractions,
  showRemainder: settings.showRemainder,
  checkRemainder: settings.checkRemainder,
  checkExcludeCategoryIds: [],
  issueEbarimt: settings.issueEbarimt,
  orderPassword: settings.orderPassword,
  permissionConfig: {
    admins: {
      directDiscount: settings.adminDiscountLimit > 0,
      directDiscountLimit: settings.adminDiscountLimit,
    },
    cashiers: {
      directDiscount: settings.cashierDiscountLimit > 0,
      directDiscountLimit: settings.cashierDiscountLimit,
      seeReport: settings.cashierSeesReport,
    },
  },
  uiOptions: {},
  initialCategoryIds: [],
  configRevision: revision,
  lastSyncedAt: settings.lastSyncedAt,
  createdAt: settings.createdAt,
  updatedAt: settings.updatedAt,
});

/** Everything the till sells by: the POS, the store's products and prices, its users and taxes. */
export const clientConfig = async ({
  orgId,
  posId,
}: PosRef): Promise<z.input<typeof ClientConfig>> => {
  const read = await withOrg(orgId, async (tx) => {
    // The revision first: what is read after it is at least as new.
    const revision = await revisionOf(tx, posId);
    const now = new Date();

    // Kept as it was: syncing is no change to the POS.
    const [settings] = await tx
      .update(pos)
      .set({ lastSyncedAt: now, updatedAt: sql`${pos.updatedAt}` })
      .where(eq(pos.id, posId))
      .returning();

    if (!settings) throw notFound();

    const hashes = await tx
      .select({ userId: posPasswords.userId, passwordHash: posPasswords.passwordHash })
      .from(posPasswords);

    return {
      revision,
      settings,
      hashes: new Map(hashes.map((row) => [row.userId, row.passwordHash])),
      products: await productsOf(tx, settings.branchId),
      categories: await tx
        .select({
          id: productCategories.id,
          code: productCategories.code,
          name: productCategories.name,
          parentId: productCategories.parentId,
        })
        .from(productCategories)
        .orderBy(asc(productCategories.name)),
    };
  });

  const { settings } = read;

  const [users, ebarimt, paymentGateways] = await Promise.all([
    tillUsers(orgId, settings, read.hashes),
    taxpayerOf(orgId, settings),
    gatewaysOf(orgId, settings),
  ]);

  return {
    pos: tillPos(settings, read.revision),
    currency: 'MNT',
    products: read.products,
    categories: read.categories,
    users,
    ebarimt,
    paymentGateways,
  };
};
