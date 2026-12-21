import { createHash } from 'node:crypto';
import { passCoreError } from '@erxes/plugin-sdk';
import { and, type Column, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { pos, posPasswords, priceListItems, priceLists, productTerms } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { type CoreProduct, lineProduct, listProducts } from '#/modules/products/core.ts';
import { termsOf } from '#/modules/products/terms.ts';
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

/** What the till sells from core's catalog: retail's active products, and the categories. */
interface TillCatalog {
  products: CoreProduct[];
  categories: { id: string; code: string | null; name: string; parentId: string | null }[];
}

const tillCatalog = async (orgId: string): Promise<TillCatalog> => {
  const [products, categories] = await Promise.all([
    listProducts(orgId, {}),
    core.forOrg(orgId).productCategories.list().catch(passCoreError('product categories')),
  ]);

  return {
    products: products.toSorted((one, other) => one.name.localeCompare(other.name)),
    categories: categories.data.map(({ id, code, name, parentId }) => ({
      id,
      code,
      name,
      parentId,
    })),
  };
};

/**
 * A fingerprint of what the till pulls: the POS, the till passwords, price lists, retail's product
 * terms, and core's products and categories. The hub asks for it every 30 s and pulls the config
 * when it moved, so what is saved in erxes reaches the till with no one pressing Sync.
 */
const changes = (table: PgTable, updatedAt: Column) =>
  sql`(select concat(count(*), max(${updatedAt})) from ${table})`;

const revisionOf = async (tx: Tx, posId: string, catalog: TillCatalog) => {
  const [row] = await tx
    .select({
      local: sql<string>`concat_ws('|', ${pos.updatedAt},
        ${changes(posPasswords, posPasswords.updatedAt)},
        ${changes(priceLists, priceLists.updatedAt)},
        ${changes(productTerms, productTerms.updatedAt)})`,
    })
    .from(pos)
    .where(eq(pos.id, posId));

  if (!row) throw notFound();

  const fingerprint = [
    row.local,
    ...catalog.products.map((product) => `${product.id}@${product.updatedAt}`),
    JSON.stringify(catalog.categories),
  ].join('|');

  return Number.parseInt(createHash('md5').update(fingerprint).digest('hex').slice(0, 7), 16);
};

export const configRevision = async ({ orgId, posId }: PosRef) => {
  const catalog = await tillCatalog(orgId);

  return withOrg(orgId, async (tx) => ({ revision: await revisionOf(tx, posId, catalog) }));
};

/** The products with their shelf prices and the open price lists' tiers for the place. */
const productsOf = async (
  tx: Tx,
  branchId: string,
  catalog: TillCatalog,
): Promise<z.input<typeof TillProduct>[]> => {
  const now = new Date();

  const terms = await termsOf(
    tx,
    catalog.products.map((product) => product.id),
  );

  const sold = catalog.products.map((product) => {
    const { name, code, barcode, unit } = lineProduct(product);

    return {
      id: product.id,
      code: code ?? '',
      name,
      barcode,
      categoryId: product.categoryId,
      unit,
      price: product.price,
      classificationCode: terms.get(product.id)?.classificationCode ?? null,
      cityTax: terms.get(product.id)?.cityTax ?? false,
    };
  });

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

/** Everything the till sells by: the POS, the products and their prices, its users and taxes. */
export const clientConfig = async ({
  orgId,
  posId,
}: PosRef): Promise<z.input<typeof ClientConfig>> => {
  const catalog = await tillCatalog(orgId);

  const read = await withOrg(orgId, async (tx) => {
    const revision = await revisionOf(tx, posId, catalog);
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
      products: await productsOf(tx, settings.branchId, catalog),
      categories: catalog.categories,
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
