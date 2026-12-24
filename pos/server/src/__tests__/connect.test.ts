import { describe, expect, it, vi } from 'vite-plus/test';
import { deferred } from './deferred.ts';
import { CODE, devices, RETAIL_UNDER_PATH, RETAIL_URL, answer } from './retailApi.ts';
import { startSuite, VERSION } from './suite.ts';
import { hub, pushAll, signIn } from './till.ts';

const server = startSuite();

const connect = (url = RETAIL_URL, code = CODE) => hub().configs.connect({ url, code });

describe('connecting a device', () => {
  it('sends the code with what the device is, and its app’s version on every call', async () => {
    await connect();

    expect(devices.asked).toMatchObject([{ code: CODE, model: 'Test till', version: VERSION }]);
    expect([...devices.versions]).toEqual([VERSION]);
  });

  it('passes on why retail refused the code, and leaves the device as it was', async () => {
    await expect(connect(RETAIL_URL, 'WRONG-CODE1')).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'This code is wrong or used',
    });

    devices.answer = 'too many';
    await expect(connect()).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many wrong codes: wait a while',
    });
    expect(await hub().configs.list()).toEqual([]);
  });

  it('sends the same code again as the same device when the answer was lost', async () => {
    devices.answer = 'lost';
    await expect(connect()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });

    devices.answer = 'given';
    await expect(connect()).resolves.toEqual({ id: 'pos-1', name: 'Main till' });

    const [first, second] = devices.asked;

    expect(first?.deviceKey).toBeTruthy();
    expect(second?.deviceKey).toBe(first?.deviceKey);
  });

  it('sends the same code again when the config didn’t come', async () => {
    answer.status = 503;
    await expect(connect()).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
    expect(await hub().configs.list()).toEqual([]);

    answer.status = 200;
    await connect();

    expect(await hub().configs.list()).toMatchObject([{ id: 'pos-1' }]);
  });

  it('keeps the newest token when a pull made with the one before ends after it', async () => {
    const { promise, resolve } = deferred();

    await connect();
    answer.held = promise;

    const older = hub().configs.sync({ posId: 'pos-1' });

    await vi.waitFor(() => expect(answer.held).toBeUndefined());
    // The button pressed twice, too: each token takes the place of the one before.
    await Promise.all([connect(), connect()]);
    resolve();
    await older;

    expect(await (await signIn()).sync.status()).toMatchObject({ connection: 'online' });
  });

  it('finds a retail under a path, however its address is typed', async () => {
    await connect(`  ${RETAIL_UNDER_PATH}/  `);

    const api = await signIn();
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });
    await pushAll();

    // Its later calls go to the same address.
    expect(await api.sync.status()).toMatchObject({ connection: 'online', synced: 1 });
  });

  it('refuses what is no web address, and an address where retail isn’t', async () => {
    await expect(connect('ftp://shop.test')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(connect('not an address')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(connect(`${RETAIL_URL}/elsewhere`)).rejects.toMatchObject({
      code: 'BAD_GATEWAY',
      message: 'Энэ хаягаас erxes хариу өгсөнгүй: хаягаа шалгаад дахин оролдоно уу',
    });
    expect(devices.asked).toEqual([]);
  });
});

// Last: it stops the stand-in for erxes.
describe('with no internet', () => {
  it('says so in the cashier’s words', async () => {
    server.closeAllConnections();
    server.close();

    await expect(connect()).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'erxes-тэй холбогдож чадсангүй: интернэтээ шалгаад дахин оролдоно уу',
    });
  });
});
