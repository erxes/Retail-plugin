import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { core as coreClient } from '#/core.ts';
import {
  ClientConfig,
  ConfigRevision,
  PosRemainders,
  PushOrdersAnswer,
} from '#/modules/pos/client/contract.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { createApp } from '#/server.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, type Client, productIn, stockIn } from '#/test/member.ts';
import { stockedWarehouse } from '#/test/warehouse.ts';

const core = fakeCore();

let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  base = `http://127.0.0.1:${address.port}/pos-client`;
});

afterAll(() => {
  server.close();
});

/** The store's hub, calling `/pos-client` with its token. */
const hubOf = (token: string) => {
  const call = async (path: string, body?: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    return { status: response.status, body: z.unknown().parse(await response.json()) };
  };

  return {
    call,
    parse: async <T extends z.ZodType>(schema: T, path: string, body?: unknown) =>
      schema.parse((await call(path, body)).body),
  };
};

/** A store with a POS, a cashier with a till password, and its hub set up. */
const tillOf = async (orgId: string, client: Client) => {
  const store = await client.places.open({
    kind: 'store',
    aimag: 'khovsgol',
    name: 'Мөрөн заал',
    departmentName: 'Жижиглэн',
  });

  core.member(`cashier-${orgId}`, 'Сараа');

  const pos = await client.pos.create({
    name: 'Мөрөн касс',
    branchId: store.branchId,
    cashierIds: [`cashier-${orgId}`],
    paymentTypes: [{ type: 'card', title: 'Карт' }],
    cashierDiscountLimit: 5,
  });

  await client.tillCredentials.setPassword({ userId: `cashier-${orgId}`, password: 'till-pass' });

  const { token } = await client.tillCredentials.issueHubToken({ posId: pos.id });

  return { store, pos, hub: hubOf(token) };
};

const NOW = '2026-12-15T10:00:00.000Z';

/** A paid till order of `quantity` milk at 3,000₮, as the hub pushes it. */
const paidOrder = (id: string, productId: string, quantity: number) => ({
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

describe('POS settings', () => {
  it('gives a warehouse or store one POS, refuses a branch that is neither, and issues its hub a token', async () => {
    const client = clientAs('org-pos-settings');

    const store = await client.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Заал',
      departmentName: 'Жижиглэн',
    });

    const warehouse = await client.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Агуулах',
      departmentName: 'Бөөний',
      gates: [{ name: 'Ундаа' }],
    });

    const pos = await client.pos.create({ name: 'Касс', branchId: store.branchId });

    expect(pos).toMatchObject({ name: 'Касс', allowTypes: ['take'], hasToken: false });
    await expect(
      client.pos.create({ name: 'Хоёр дахь', branchId: store.branchId }),
    ).rejects.toMatchObject({ code: 'POS_TAKEN' });
    await expect(
      client.pos.create({ name: 'Агуулах', branchId: warehouse.branchId }),
    ).resolves.toMatchObject({ branchId: warehouse.branchId });
    await expect(
      client.pos.create({ name: 'Хаалга', branchId: warehouse.gates[0]?.id ?? '' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await client.pos.update({
      id: pos.id,
      cashierIds: ['cashier-1'],
      paymentTypes: [{ type: 'card', title: 'Карт' }],
    });
    await expect(
      client.pos.update({ id: pos.id, allowTypes: ['take', 'delivery'], banFractions: true }),
    ).resolves.toMatchObject({
      allowTypes: ['take', 'delivery'],
      banFractions: true,
      cashierIds: ['cashier-1'],
      paymentTypes: [{ type: 'card', title: 'Карт' }],
      showRemainder: true,
    });

    const { token } = await client.tillCredentials.issueHubToken({ posId: pos.id });

    expect(token).toMatch(/^pos_/);
    await expect(client.pos.list()).resolves.toMatchObject({
      items: [{ hasToken: true }, { hasToken: false }],
    });
    await expect(
      clientAs('org-pos-settings', [PERMISSIONS.orderView]).tillCredentials.issueHubToken({
        posId: pos.id,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('the hub’s /pos-client', () => {
  it('refuses a request without the POS’s token', async () => {
    expect((await hubOf('pos_forged').call('/config')).status).toBe(401);
  });

  it('pulls the store’s products with their price tiers, its cashiers, and a revision that moves', async () => {
    const client = clientAs('org-pos-config');
    const { hub } = await tillOf('org-pos-config', client);
    const milk = await productIn(client, 'milk', 300_000);

    await client.priceLists.create({
      name: 'Бөөний үнэ',
      items: [{ productId: milk, minQuantity: 6, price: 280_000 }],
    });

    const config = await hub.parse(ClientConfig, '/config');

    expect(config.products).toMatchObject([
      { id: milk, price: 300_000, tiers: [{ minQuantity: 6, price: 280_000 }] },
    ]);
    expect(config.users).toMatchObject([
      { id: 'cashier-org-pos-config', fullName: 'Сараа', isAdmin: false },
    ]);
    expect(config.pos.permissionConfig.cashiers).toMatchObject({ directDiscountLimit: 5 });

    const { revision } = await hub.parse(ConfigRevision, '/config/revision');

    expect(revision).toBe(config.pos.configRevision);

    await productIn(client, 'bread', 150_000);

    await expect(hub.parse(ConfigRevision, '/config/revision')).resolves.not.toEqual({ revision });
  });

  it('gives the till every barcode a product is sold under, and how many make a box', async () => {
    const orgId = 'org-pos-barcodes';
    const client = clientAs(orgId);
    const { hub } = await tillOf(orgId, client);

    await coreClient.forOrg(orgId).products.create({
      kind: 'goods',
      name: 'Кока-Кола 0.5л',
      code: 'cola',
      barcodes: ['4870001', '4870002'],
      subUnits: [{ unit: 'box', ratio: 24 }],
    });

    await expect(hub.parse(ClientConfig, '/config')).resolves.toMatchObject({
      products: [{ code: 'cola', barcodes: ['4870001', '4870002'], packSize: 24 }],
    });
  });

  it('takes a paid order off the store’s stock once, gives it back on a return, and keeps its receipts', async () => {
    const orgId = 'org-pos-hub';
    const client = clientAs(orgId);
    const { store, hub } = await tillOf(orgId, client);
    const milk = await productIn(client, 'milk', 300_000);

    await stockIn(client, store.branchId, [{ productId: milk, quantity: 10, unitCost: 200_000 }]);

    const sold = paidOrder('till-1', milk, 3);
    const first = await hub.parse(PushOrdersAnswer, '/orders', { orders: [sold] });
    const again = await hub.parse(PushOrdersAnswer, '/orders', { orders: [sold] });
    const retailId = first.orders[0]?.id ?? '';

    expect(again.orders[0]?.id).toBe(retailId);
    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 7 });
    await expect(client.orders.get({ id: retailId })).resolves.toMatchObject({
      kind: 'pos',
      status: 'delivered',
      branchId: store.branchId,
      total: 900_000,
      cashAmount: 900_000,
    });

    await expect(hub.parse(PosRemainders, '/remainders')).resolves.toEqual({
      remainders: [{ productId: milk, remainder: 7 }],
    });

    const returned = {
      ...sold,
      status: 'return',
      returnInfo: { cashAmount: 900_000, returnedAt: NOW },
      receipts: [
        ...sold.receipts,
        { ...sold.receipts[0], id: 'till-1-return', kind: 'return', returnOfId: 'till-1-receipt' },
      ],
    };

    await hub.parse(PushOrdersAnswer, '/orders', { orders: [returned] });

    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 10 });
    await expect(client.orders.get({ id: retailId })).resolves.toMatchObject({
      status: 'returned',
    });

    const { data } = await client.receipts.list({});
    const put = data.find((receipt) => receipt.kind === 'put');

    expect(data).toHaveLength(2);
    expect(put).toMatchObject({ status: 'success', billId: 'bill-till-1', totalAmount: 900_000 });
    expect(data.find((receipt) => receipt.kind === 'return')).toMatchObject({
      returnOfId: put?.id,
    });
  });

  it('sells at a warehouse from its stock, the count its catalog and orders see', async () => {
    const orgId = 'org-pos-warehouse';
    const client = clientAs(orgId);
    const at = await stockedWarehouse(client);
    const pos = await client.pos.create({ name: 'Агуулахын касс', branchId: at.branchId });
    const { token } = await client.tillCredentials.issueHubToken({ posId: pos.id });
    const hub = hubOf(token);

    await hub.parse(PushOrdersAnswer, '/orders', {
      orders: [{ ...paidOrder('till-water', at.water, 2), userId: 'cashier' }],
    });

    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({ quantity: 4 });

    const { remainders } = await hub.parse(PosRemainders, '/remainders');

    expect(new Map(remainders.map((row) => [row.productId, row.remainder]))).toEqual(
      new Map([
        [at.water, 4],
        [at.milk, 20],
        [at.juice, 10],
      ]),
    );
  });

  it('refuses an order with a product retail lacks and saves the rest', async () => {
    const orgId = 'org-pos-refused';
    const client = clientAs(orgId);
    const { hub } = await tillOf(orgId, client);
    const milk = await productIn(client, 'milk', 300_000);

    const { orders } = await hub.parse(PushOrdersAnswer, '/orders', {
      orders: [paidOrder('till-gone', 'no-such-product', 1), paidOrder('till-ok', milk, 1)],
    });

    expect(orders[0]?.error).toMatch(/.+/);
    expect(orders[0]?.id).toBeUndefined();
    expect(orders[1]?.id).toMatch(/.+/);
    expect(orders[1]?.error).toBeUndefined();
  });

  it('finds buyers among retail’s contacts and adds a customer once', async () => {
    const orgId = 'org-pos-buyers';
    const client = clientAs(orgId);
    const { hub } = await tillOf(orgId, client);

    await client.customers.create({ firstName: 'Болд', primaryPhone: '99112233' });

    await expect(
      hub.call('/buyers/search', { kind: 'customer', search: '9911' }),
    ).resolves.toMatchObject({
      body: { buyers: [{ kind: 'customer', name: 'Болд', phone: '99112233' }] },
    });

    const added = await hub.call('/buyers', { firstName: 'Сүх', primaryPhone: '88001122' });
    const same = await hub.call('/buyers', { firstName: 'Сүх', primaryPhone: '88001122' });

    expect(same.body).toEqual(added.body);
  });

  it('keeps a confirmed cash-up, sends it back to the till, and hears it was opened again', async () => {
    const orgId = 'org-pos-covers';
    const client = clientAs(orgId);
    const { hub } = await tillOf(orgId, client);

    const cover = {
      id: 'cover-1',
      status: 'confirm',
      beginAt: '2026-12-15T00:00:00.000Z',
      endAt: NOW,
      userId: `cashier-${orgId}`,
      details: [{ paidType: 'cash', expected: 900_000, counted: 890_000 }],
    };

    await hub.call('/covers', cover);

    const { items } = await client.posCovers.list({});

    expect(items).toMatchObject([{ hubId: 'cover-1', status: 'confirm', sentBackAt: null }]);

    await client.posCovers.sendBack({ id: items[0]?.id ?? '' });

    await expect(hub.call('/covers/reopened')).resolves.toMatchObject({
      body: { ids: ['cover-1'] },
    });

    await hub.call('/covers/reopened', { ids: ['cover-1'] });

    await expect(hub.call('/covers/reopened')).resolves.toMatchObject({ body: { ids: [] } });
    await expect(client.posCovers.list({})).resolves.toMatchObject({
      items: [{ status: 'reconf', sentBackAt: null }],
    });
  });
});
