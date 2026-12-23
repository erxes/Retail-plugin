import type { PluginMember } from '@erxes/plugin-sdk';
import { createRouterClient } from '@orpc/server';
import { PERMISSIONS } from '#/permissions.ts';
import { webRouter } from '#/router.ts';
import { fakeCore } from './core.ts';

export const clientAs = (
  orgId: string,
  permissions: string[] = Object.values(PERMISSIONS),
  userId = `user-${orgId}`,
) => {
  const member: PluginMember = {
    userId,
    orgId,
    role: 'member',
    permissions,
    can: (action) => permissions.includes(action),
    tier: 'pro',
    access: 'full',
    canChange: () => true,
    saas: false,
    bundles: [],
  };

  return createRouterClient(webRouter, { context: { member } });
};

export type Client = ReturnType<typeof clientAs>;

export const balanceOf = async (client: Client, productId: string, branchId: string) => {
  const { items } = await client.stock.balances({ branchId, productIds: productId });

  return items[0] ?? { quantity: 0, reserved: 0, free: 0, coming: 0 };
};

export const productIn = async (client: Client, code: string, price = 0) =>
  (await client.products.create({ code, name: code, price })).id;

export const companyIn = async (client: Client, primaryName: string, registerNumber?: string) =>
  (await client.companies.create({ primaryName, registerNumber })).id;

/** Goods into a place, posted: into a warehouse they land at their gates. */
export const stockIn = async (
  client: Client,
  branchId: string,
  lines: { productId: string; quantity: number; unitCost?: number }[],
) => {
  const draft = await client.stockDocuments.create({ kind: 'receipt', branchId, lines });

  return client.stockDocuments.post({ id: draft.id });
};

/** A company approved as a B2B store, with credit when a limit is given. */
export const storeIn = async (
  client: Client,
  name: string,
  { creditLimit = 0, creditDays = 0, zoneId = null }: StoreTerms = {},
) => {
  const companyId = await companyIn(client, name);
  const store = await client.b2bStores.create({ companyId, zoneId });

  await client.b2bStores.approve({ id: store.id, creditLimit, creditDays });

  return companyId;
};

interface StoreTerms {
  creditLimit?: number;
  creditDays?: 0 | 14 | 30 | 45;
  zoneId?: string | null;
}

/** Rows in one order, to compare lists whose order the query leaves open. */
export const sorted = <T>(rows: T[]) =>
  rows.toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

/**
 * A store or warehouse at a branch core has under the id a test names it by, with a department
 * of its own: what orders and stock documents need. Opening it again keeps the one there.
 */
export const placeAt = async (
  client: Client,
  branchId: string,
  kind: 'store' | 'warehouse' = 'store',
) => {
  fakeCore().branch(branchId, branchId);

  const [open] = (await client.places.list({})).items.filter((one) => one.branchId === branchId);

  if (open) return open;

  return client.places.open({
    kind,
    branchId,
    departmentName: `${branchId} alba`,
    aimag: 'khovsgol',
  });
};
