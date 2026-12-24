import { onTestFinished } from 'vite-plus/test';
import { config } from '#/config.ts';
import { fakeCore } from '#/test/core.ts';
import type { Client } from '#/test/member.ts';
import { connectTill } from '#/test/till.ts';

// What the POS tests share: a store with its till, what the till sends, and core out of reach.

/** A store with a POS, a cashier with a till password, and a device set up as its till. */
export const tillOf = async (base: string, orgId: string, client: Client) => {
  const store = await client.places.open({
    kind: 'store',
    aimag: 'khovsgol',
    name: 'Мөрөн заал',
    departmentName: 'Жижиглэн',
  });

  fakeCore().member(`cashier-${orgId}`, 'Сараа');

  const pos = await client.pos.create({
    name: 'Мөрөн касс',
    branchId: store.branchId,
    cashierIds: [`cashier-${orgId}`],
    paymentTypes: [{ type: 'card', title: 'Карт' }],
    cashierDiscountLimit: 5,
  });

  await client.tillCredentials.setPassword({ userId: `cashier-${orgId}`, password: 'till-pass' });

  return { store, pos, hub: await connectTill(base, client, pos.id) };
};

export const NOW = '2026-12-15T10:00:00.000Z';

/** A paid till order of `quantity` milk at 3,000₮, as the hub pushes it. */
export const paidOrder = (id: string, productId: string, quantity: number) => ({
  id,
  number: '20261215_0001',
  status: 'complete',
  type: 'take',
  userId: 'cashier-org-pos-hub',
  totalAmount: quantity * 300_000,
  cashAmount: quantity * 300_000,
  createdAt: NOW,
  paidAt: NOW,
  lines: [{ productId, name: 'milk', quantity, unitPrice: 300_000 }],
  receipts: [
    {
      id: `${id}-receipt`,
      kind: 'put',
      status: 'success',
      type: 'B2C_RECEIPT',
      totalAmount: quantity * 300_000,
      billId: `bill-${id}`,
      billDate: '2026-12-15 10:00:00',
      lottery: 'AB 12345678',
    },
  ],
});

/** Takes core out of reach until what it answers is called, or the test is over. */
export const cutCoreOff = () => {
  const { fetch } = globalThis;
  const { origin } = new URL(config.coreUrl);

  const reach = () => {
    globalThis.fetch = fetch;
  };

  globalThis.fetch = (input, init) =>
    new URL(input instanceof Request ? input.url : input).origin === origin
      ? Promise.reject(new TypeError('fetch failed'))
      : fetch(input, init);
  onTestFinished(reach);

  return reach;
};
