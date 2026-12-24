import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { core as coreClient } from '#/core.ts';
import {
  ClientConfig,
  ConfigRevision,
  PosRemainders,
  PushOrdersAnswer,
} from '#/modules/pos/client/contract.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, productIn } from '#/test/member.ts';
import { connectTill, serveApp } from '#/test/till.ts';
import { stockedWarehouse } from '#/test/warehouse.ts';
import { NOW, paidOrder, tillOf } from './shop.ts';

const core = fakeCore();

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

describe('POS settings', () => {
  it('gives a warehouse or store one POS, and refuses a branch that is neither', async () => {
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

    expect(pos).toMatchObject({ name: 'Касс', allowTypes: ['take'], deviceCount: 0 });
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
    await expect(
      clientAs('org-pos-settings', [PERMISSIONS.orderView]).pos.update({
        id: pos.id,
        name: 'Өөр нэр',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('is read, changed and removed only by who works at its place', async () => {
    const orgId = 'org-pos-reach';
    const client = clientAs(orgId);
    const { pos } = await tillOf(base, orgId, client);
    const here = clientAs(orgId, undefined, 'manager-here');
    const elsewhere = clientAs(orgId, undefined, 'manager-elsewhere');

    core.restrict('manager-here', [pos.branchId]);
    core.restrict('manager-elsewhere', ['another-branch']);

    const refused = { code: 'FORBIDDEN', message: 'You do not work at this place' };

    await expect(here.pos.list()).resolves.toMatchObject({ items: [{ id: pos.id }] });
    await expect(here.pos.get({ id: pos.id })).resolves.toMatchObject({ id: pos.id });
    await expect(elsewhere.pos.list()).resolves.toEqual({ items: [] });
    await expect(elsewhere.pos.get({ id: pos.id })).rejects.toMatchObject(refused);
    await expect(elsewhere.pos.update({ id: pos.id, name: 'Минийх' })).rejects.toMatchObject(
      refused,
    );
    await expect(elsewhere.pos.remove({ id: pos.id })).rejects.toMatchObject(refused);
    await expect(client.pos.get({ id: pos.id })).resolves.toMatchObject({ name: 'Мөрөн касс' });
  });
});

describe('a till’s /pos-client', () => {
  it('pulls the store’s products with their price tiers, its cashiers, and a revision that moves', async () => {
    const client = clientAs('org-pos-config');
    const { hub } = await tillOf(base, 'org-pos-config', client);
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
    const { hub } = await tillOf(base, orgId, client);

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

  it('sells at a warehouse from its stock, the count its catalog and orders see', async () => {
    const orgId = 'org-pos-warehouse';
    const client = clientAs(orgId);
    const at = await stockedWarehouse(client);
    const pos = await client.pos.create({ name: 'Агуулахын касс', branchId: at.branchId });
    const hub = await connectTill(base, client, pos.id);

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

  it('finds buyers among retail’s contacts and adds a customer once', async () => {
    const orgId = 'org-pos-buyers';
    const client = clientAs(orgId);
    const { hub } = await tillOf(base, orgId, client);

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

  it('keeps a confirmed cash-up, sends it back to its own till, and hears it was opened again', async () => {
    const orgId = 'org-pos-covers';
    const client = clientAs(orgId);
    const { pos, hub } = await tillOf(base, orgId, client);
    const other = await connectTill(base, client, pos.id, { deviceKey: 'device-2' });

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

    expect(items).toMatchObject([
      { hubId: 'cover-1', status: 'confirm', sentBackAt: null, deviceNumber: 1 },
    ]);

    await client.posCovers.sendBack({ id: items[0]?.id ?? '' });

    // The place's other till has no such cash-up: it neither hears of it nor settles it.
    await expect(other.call('/covers/reopened')).resolves.toMatchObject({ body: { ids: [] } });
    await other.call('/covers/reopened', { ids: ['cover-1'] });

    await expect(hub.call('/covers/reopened')).resolves.toMatchObject({
      body: { ids: ['cover-1'] },
    });

    await hub.call('/covers/reopened', { ids: ['cover-1'] });

    await expect(hub.call('/covers/reopened')).resolves.toMatchObject({ body: { ids: [] } });
    await expect(client.posCovers.list({})).resolves.toMatchObject({
      items: [{ status: 'reconf', sentBackAt: null }],
    });
  });

  it('has its cash-ups read and sent back only by who works at its place', async () => {
    const orgId = 'org-pos-covers-reach';
    const client = clientAs(orgId);
    const { pos, hub } = await tillOf(base, orgId, client);
    const elsewhere = clientAs(orgId, undefined, 'manager-of-another-place');

    core.restrict('manager-of-another-place', ['another-branch']);
    await hub.call('/covers', { id: 'cover-1', status: 'confirm', endAt: NOW });

    const [cover] = (await client.posCovers.list({ posId: pos.id })).items;
    const refused = { code: 'FORBIDDEN', message: 'You do not work at this place' };
    const id = cover?.id ?? '';

    await expect(elsewhere.posCovers.list({})).resolves.toMatchObject({ items: [] });
    await expect(elsewhere.posCovers.list({ posId: pos.id })).rejects.toMatchObject(refused);
    await expect(elsewhere.posCovers.sendBack({ id })).rejects.toMatchObject(refused);
    await expect(hub.call('/covers/reopened')).resolves.toMatchObject({ body: { ids: [] } });

    await expect(client.posCovers.sendBack({ id: 'no-such' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect((await client.posCovers.sendBack({ id })).sentBackAt).toBeInstanceOf(Date);
  });
});
