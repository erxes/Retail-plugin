import { portalRequestOf } from '@erxes/plugin-sdk/portal';
import { createRouterClient } from '@orpc/server';
import { portalRouter } from '#/modules/portal/router.ts';
import type { Client } from './member.ts';

/** An organisation's shop portal: core's portal ids are unique across organisations. */
const portalOf = (orgId: string) => `portal-${orgId}`;

/** The shop portal's API as its app calls it: a customer signed in, or a visitor (null). */
export const shopperAs = (orgId: string, customerId: string | null, portalId = portalOf(orgId)) =>
  createRouterClient(portalRouter, {
    context: {
      call: portalRequestOf(
        {},
        {
          key: { orgId, portalId, keyId: 'app-key', kind: 'publishable', origin: null },
          customer: customerId ? { orgId, customerId, portalId, agentId: null } : null,
        },
      ),
    },
  });

/** The B2B store of a company. */
export const storeIdOf = async (client: Client, companyId: string) => {
  const { items } = await client.b2bStores.list({});
  const store = items.find((one) => one.companyId === companyId);

  if (!store) throw new Error(`No store for ${companyId}`);

  return store.id;
};

/** Connects the organisation's shop portal and gives a customer access to a company's store. */
export const grantShop = async (
  client: Client,
  orgId: string,
  {
    companyId,
    customerId,
    role = 'owner',
  }: { companyId: string; customerId: string; role?: 'owner' | 'staff' },
) => {
  const storeId = await storeIdOf(client, companyId);
  const portalId = portalOf(orgId);

  await client.b2bPortal.connect({ portalId });
  await client.b2bPortal.grant({ storeId, portalId, customerId, role });

  return storeId;
};
