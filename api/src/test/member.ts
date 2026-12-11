import type { PluginMember } from '@erxes/plugin-sdk';
import { createRouterClient } from '@orpc/server';
import { PERMISSIONS } from '#/permissions.ts';
import { router } from '#/router.ts';

export const clientAs = (orgId: string, permissions: string[] = Object.values(PERMISSIONS)) => {
  const member: PluginMember = {
    userId: `user-${orgId}`,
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

  return createRouterClient(router, { context: { member } });
};

export type Client = ReturnType<typeof clientAs>;

export const balanceOf = async (client: Client, productId: string, branchId: string) => {
  const { items } = await client.stock.balances({ branchId, productIds: productId });

  return items[0] ?? { quantity: 0, value: 0 };
};

export const productIn = async (client: Client, code: string, price = 0) =>
  (await client.products.create({ code, name: code, price })).id;

export const companyIn = async (client: Client, primaryName: string, registerNumber?: string) =>
  (await client.companies.create({ primaryName, registerNumber })).id;
