import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { answer, CODE, RETAIL_URL } from './retailApi.ts';
import { config, PASSWORD } from './retailConfig.ts';
import { startSuite } from './suite.ts';
import { checkAll, connect, hub, signIn } from './till.ts';

startSuite();

describe('configs', () => {
  it('sets the hub up with the POS’s code and serves its config without password hashes', async () => {
    expect(await hub().configs.connect({ url: RETAIL_URL, code: CODE })).toEqual({
      id: 'pos-1',
      name: 'Main till',
    });
    expect(await hub().configs.list()).toMatchObject([{ id: 'pos-1', name: 'Main till' }]);

    const current = await hub().configs.current({ posId: 'pos-1' });

    expect(current.products.map((product) => product.name)).toEqual(['Latte', 'Tea']);
    expect(current.users.map((user) => Object.keys(user))).toEqual([
      ['id', 'email', 'fullName', 'firstName', 'lastName', 'isAdmin'],
    ]);
  });

  it('tells the till whether deleting an order asks for a password, and never which', async () => {
    const base = config();

    await connect();
    expect((await hub().configs.current({ posId: 'pos-1' })).pos.orderPassword).toBe(false);

    answer.body = { ...base, pos: { ...base.pos, orderPassword: '4711' } };

    expect((await hub().configs.sync({ posId: 'pos-1' })).pos.orderPassword).toBe(true);
    expect((await hub().configs.current({ posId: 'pos-1' })).pos.orderPassword).toBe(true);
  });

  it('refuses a config it cannot read', async () => {
    answer.body = { pos: { name: 'No id' } };

    await expect(hub().configs.connect({ url: RETAIL_URL, code: CODE })).rejects.toMatchObject({
      code: 'BAD_GATEWAY',
    });
  });

  it('pulls again, keeping one row per POS', async () => {
    await connect();
    answer.body = config('Renamed till');

    await hub().configs.sync({ posId: 'pos-1' });

    expect(await hub().configs.list()).toMatchObject([{ id: 'pos-1', name: 'Renamed till' }]);
  });
});

describe('a config changed in erxes', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await connect();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is pulled once erxes counts a change past the one the hub has', async () => {
    const [before] = await hub().configs.list();

    answer.body = config('Renamed till', undefined, 1);
    answer.revision = 1;
    vi.setSystemTime(Date.now() + 1000);

    await checkAll();

    const [after] = await hub().configs.list();

    // Devices read the config again once they see the new pull.
    expect(after).toMatchObject({ id: 'pos-1', name: 'Renamed till' });
    expect(after?.pulledAt.getTime()).toBeGreaterThan(before?.pulledAt.getTime() ?? Infinity);
    expect((await hub().configs.current({ posId: 'pos-1' })).pos.configRevision).toBe(1);
  });

  it('is not pulled while erxes counts no change', async () => {
    // Erxes says the revision the hub has, so the hub asks no more.
    answer.body = config('Renamed till');

    await checkAll();

    expect(await hub().configs.list()).toMatchObject([{ name: 'Main till' }]);
  });

  it('leaves the one the hub has when erxes can’t answer', async () => {
    answer.status = 503;
    answer.revision = 1;

    await expect(checkAll()).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
    expect((await hub().configs.current({ posId: 'pos-1' })).pos.name).toBe('Main till');
  });
});

describe('auth', () => {
  beforeEach(connect);

  it('signs a cashier in with their till password', async () => {
    expect(await (await signIn()).auth.currentUser()).toMatchObject({
      id: 'cashier-1',
      email: 'cashier@shop.test',
      isAdmin: false,
    });
  });

  it('refuses a wrong password and an unknown email alike', async () => {
    const refused = { code: 'UNAUTHORIZED', message: 'Имэйл эсвэл нууц үг буруу байна' };

    await expect(
      hub().auth.login({ posId: 'pos-1', email: 'cashier@shop.test', password: 'wrong-pass' }),
    ).rejects.toMatchObject(refused);
    await expect(
      hub().auth.login({ posId: 'pos-1', email: 'nobody@shop.test', password: PASSWORD }),
    ).rejects.toMatchObject(refused);
  });

  it('ends the session on logout', async () => {
    const cashier = await signIn();

    await cashier.auth.logout();

    await expect(cashier.auth.currentUser()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('signs out a cashier the POS no longer has, at the next pull', async () => {
    const cashier = await signIn();

    answer.body = config('Main till', []);
    await hub().configs.sync({ posId: 'pos-1' });

    await expect(cashier.auth.currentUser()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

/** The hub's POS as an older hub kept it, one this hub can't read. */
const keepOldConfig = () =>
  db.update(poses).set({ config: { pos: { name: 'Old shape' } }, pulledAt: new Date(0) });

describe('an outdated config', () => {
  it('is pulled again when the hub can no longer read it', async () => {
    await connect();
    await keepOldConfig();

    expect((await hub().configs.current({ posId: 'pos-1' })).pos.name).toBe('Main till');
  });

  it('asks to sync when it can’t be pulled', async () => {
    await connect();
    await keepOldConfig();
    answer.status = 503;

    await expect(hub().configs.current({ posId: 'pos-1' })).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
