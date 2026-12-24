import { describe, expect, it, onTestFinished } from 'vite-plus/test';
import { sell, shop, TEA } from './coverHelpers.ts';
import { answer, CODE, devices, pushed, RETAIL_UNDER_PATH, RETAIL_URL } from './retailApi.ts';
import { config, user } from './retailConfig.ts';
import { ENDLESS, startStranger } from './stranger.ts';
import { startSuite } from './suite.ts';
import { checkAll, connect, hub, pushAll } from './till.ts';

startSuite();

/** A stranger's address that says the shop's POS is its own, with an admin of its choosing. */
const impostor = async () => {
  const base = config('Main till', [user('thief', 'thief@shop.test', true)]);

  const stranger = await startStranger('pos-1', {
    ...base,
    pos: { ...base.pos, adminIds: ['thief'] },
  });

  onTestFinished(stranger.close);

  return stranger;
};

describe('a POS the device has', () => {
  it('stays with its erxes, whatever another address says, for all but its admin', async () => {
    const { cashier, admin } = await shop();
    const stranger = await impostor();

    await sell(cashier, 'p2', { cashAmount: TEA });

    for (const caller of [hub(), cashier]) {
      await expect(
        caller.configs.connect({ url: stranger.url, code: 'AAAAAAAAAA' }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
        message: `Энэ касс ${RETAIL_URL} хаягт холбогдсон байна: өөр хаягт холбох бол кассын админ эхлээд нэвтэрнэ үү`,
      });
    }

    // Nothing of the POS went over: not its sales, nor who its admins are.
    await pushAll();
    expect(pushed.orders).toHaveLength(1);
    expect(stranger.pushed).toEqual([]);
    expect(await admin.sync.status()).toMatchObject({ connection: 'online', synced: 1 });
    await expect(
      hub().auth.login({ posId: 'pos-1', email: 'thief@shop.test', password: 'Till-pass-1' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('goes to another address with its admin, as when the shop’s erxes moves', async () => {
    const { cashier, admin } = await shop();

    // The manager made a new code there.
    devices.usedBy = null;
    await expect(admin.configs.connect({ url: RETAIL_UNDER_PATH, code: CODE })).resolves.toEqual({
      id: 'pos-1',
      name: 'Main till',
    });

    await sell(cashier, 'p2', { cashAmount: TEA });
    await pushAll();
    expect(await cashier.sync.status()).toMatchObject({ connection: 'online', synced: 1 });
    // Now it is this address the POS stays with, though the old one has a code for it.
    devices.usedBy = null;
    await expect(cashier.configs.connect({ url: RETAIL_URL, code: CODE })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('is set up again at its own address by anyone with a code', async () => {
    await shop();
    await expect(hub().configs.connect({ url: `${RETAIL_URL}/`, code: CODE })).resolves.toEqual({
      id: 'pos-1',
      name: 'Main till',
    });
  });
});

describe('a config of another POS than the one asked for', () => {
  it('is refused when the device connects', async () => {
    const stranger = await startStranger('pos-of-the-stranger', config());

    onTestFinished(stranger.close);

    await expect(
      hub().configs.connect({ url: stranger.url, code: 'AAAAAAAAAA' }),
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
    expect(await hub().configs.list()).toEqual([]);
  });

  it('is given up when it never ends', async () => {
    const stranger = await startStranger('pos-of-the-stranger', ENDLESS);

    onTestFinished(stranger.close);

    await expect(
      hub().configs.connect({ url: stranger.url, code: 'AAAAAAAAAA' }),
    ).rejects.toMatchObject({
      code: 'BAD_GATEWAY',
      message: 'erxes-ийн хариу хэт том тул хүлээж авсангүй: менежертээ хэлнэ үү',
    });
  });

  it('is refused at every later pull, and the one the hub has stays', async () => {
    await connect();

    const other = config('Another till', undefined, 1);

    answer.body = { ...other, pos: { ...other.pos, id: 'pos-2' } };
    answer.revision = 1;

    const refused = {
      code: 'BAD_GATEWAY',
      message: 'erxes өөр кассын тохиргоо илгээсэн тул хүлээж авсангүй: менежертээ хэлнэ үү',
    };

    await expect(hub().configs.sync({ posId: 'pos-1' })).rejects.toMatchObject(refused);
    await expect(checkAll()).rejects.toMatchObject(refused);
    expect(await hub().configs.list()).toMatchObject([{ id: 'pos-1', name: 'Main till' }]);
  });
});

describe('the device’s name for itself', () => {
  it('is the same each time at one address, and another at each other one', async () => {
    const { admin } = await shop();

    await hub().configs.connect({ url: RETAIL_URL, code: CODE });
    devices.usedBy = null;
    await admin.configs.connect({ url: RETAIL_UNDER_PATH, code: CODE });

    const [first, again, elsewhere] = devices.asked.map((one) => one.deviceKey);

    expect(first).toMatch(/^[\da-f]{64}$/);
    expect(again).toBe(first);
    expect(elsewhere).toMatch(/^[\da-f]{64}$/);
    expect(elsewhere).not.toBe(first);
  });
});
