import { eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { posDevices } from '#/db/schema.ts';
import { ClientConfig, DeviceConnected } from '#/modules/pos/client/contract.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, type Client, placeAt } from '#/test/member.ts';
import { callRetail, connectTill, sendCode, serveApp } from '#/test/till.ts';

const core = fakeCore();

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

afterEach(() => {
  vi.useRealTimers();
});

const posIn = async (client: Client, branchId: string) => {
  await placeAt(client, branchId);

  return (await client.pos.create({ name: 'Касс', branchId })).id;
};

const statusOf = async (token: string) => (await callRetail(base, '/config', { token })).status;

/** Moves the clock on: codes run out by it. */
const wait = (hours: number) => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + hours * 3_600_000 });
};

const MINUTE = 60_000;

/** A refusal in these words, which the till shows as they come. */
const refusal = (status: number, words: RegExp) => ({ status, body: { message: matching(words) } });

const matching = (words: RegExp): unknown => expect.stringMatching(words);

describe('a new till', () => {
  it('is set up with a code typed any way, which the same device may send again and no other', async () => {
    const client = clientAs('org-device-code');
    const posId = await posIn(client, 'branch-device-code');
    const added = await client.tillCredentials.addDevice({ posId });

    expect(added.code).toMatch(/^[2-9A-HJKMNP-Z]{10}$/);
    expect(added.link).toBe(`http://localhost:3399/pos#${added.code}`);
    expect(added.expiresAt.getTime() - Date.now()).toBeGreaterThan(24 * 60 * MINUTE - MINUTE);

    const typed = ` ${added.code.slice(0, 5)}-${added.code.slice(5)} `.toLowerCase();
    const first = DeviceConnected.parse((await sendCode(base, typed)).body);

    expect(first).toEqual({ posId, token: matching(/^pos_org-device-code\./) });
    expect(await statusOf(first.token)).toBe(200);

    // Its answer was lost: the device sends the code again, and only the new token opens the till.
    const again = DeviceConnected.parse((await sendCode(base, added.code)).body);

    expect(await statusOf(again.token)).toBe(200);
    expect(await statusOf(first.token)).toBe(401);

    await expect(sendCode(base, added.code, { deviceKey: 'device-2' })).resolves.toEqual(
      refusal(400, /өөр төхөөрөмж холбогдсон.*шинэ код/),
    );
    await expect(client.posDevices.list({ posId })).resolves.toMatchObject({
      items: [{ number: 1, platform: 'windows', model: 'KASS-1', version: '1.0.0', online: true }],
    });
  });

  it('is set up with a code typed on a Mongolian keyboard, whose letters look the same', async () => {
    const client = clientAs('org-device-cyrillic');
    const posId = await posIn(client, 'branch-device-cyrillic');
    const latin = 'ABCEHKMPTXY';
    const cyrillic = 'АВСЕНКМРТХУ';
    const untyped = new Set(latin);

    // A code's letters are random: codes until each of these was in one.
    while (untyped.size > 0) {
      const { code } = await client.tillCredentials.addDevice({ posId });

      const typed = code.replaceAll(
        /[ABCEHKMPTXY]/g,
        (letter) => cyrillic[latin.indexOf(letter)] ?? letter,
      );

      await expect(sendCode(base, typed)).resolves.toMatchObject({ status: 200 });

      for (const letter of code) untyped.delete(letter);
    }
  });

  it('is refused with a code past its 24 hours', async () => {
    const client = clientAs('org-device-late');
    const posId = await posIn(client, 'branch-device-late');
    const { code } = await client.tillCredentials.addDevice({ posId });
    const { code: late } = await client.tillCredentials.addDevice({ posId });

    wait(23.9);
    await expect(sendCode(base, code)).resolves.toMatchObject({ status: 200 });

    wait(0.2);
    await expect(sendCode(base, late, { deviceKey: 'device-2' })).resolves.toEqual(
      refusal(400, /хугацаа.*дууссан.*шинэ код/),
    );
  });

  it('is refused when it sends no JSON, or not what a device sends', async () => {
    const broken = await fetch(`${base}/pos-client/connect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });

    expect(broken.status).toBe(400);
    await expect(callRetail(base, '/connect', { body: { code: 'K7QF3MWX9P' } })).resolves.toEqual(
      refusal(400, /deviceKey/),
    );
  });

  it('is refused with a code nobody made, and an address that keeps guessing waits', async () => {
    const { base: guessed, close: stop } = await serveApp();

    onTestFinished(stop);

    const client = clientAs('org-device-guess');
    const posId = await posIn(client, 'branch-device-guess');
    const { code } = await client.tillCredentials.addDevice({ posId });
    const guesser = { 'x-forwarded-for': '203.0.113.7' };

    const guess = async (left: number): Promise<number[]> =>
      left === 0
        ? []
        : [(await sendCode(guessed, 'ZZZZZZZZZZ', {}, guesser)).status, ...(await guess(left - 1))];

    await expect(sendCode(guessed, 'буруу', {}, guesser)).resolves.toEqual(
      refusal(400, /Ийм код алга.*шинэ код/),
    );
    // The right code, sent as often as it takes, counts for nothing.
    await expect(sendCode(guessed, code, {}, guesser)).resolves.toMatchObject({ status: 200 });
    await expect(sendCode(guessed, code, {}, guesser)).resolves.toMatchObject({ status: 200 });

    expect(await guess(19)).toEqual(Array.from({ length: 19 }, () => 400));
    await expect(sendCode(guessed, code, {}, guesser)).resolves.toEqual(
      refusal(429, /олон удаа буруу.*15 минут/),
    );

    // Another shop's address is not held up.
    await expect(
      sendCode(guessed, code, {}, { 'x-forwarded-for': '203.0.113.8' }),
    ).resolves.toMatchObject({ status: 200 });
  });

  it('gets the next number, and comes back as the same till', async () => {
    const client = clientAs('org-device-numbers');
    const posId = await posIn(client, 'branch-device-numbers');

    const numberOf = async (deviceKey: string) => {
      const till = await connectTill(base, client, posId, { deviceKey });

      return (await till.parse(ClientConfig, '/config')).device.number;
    };

    await expect(numberOf('a')).resolves.toBe(1);
    await expect(numberOf('b')).resolves.toBe(2);
    await expect(numberOf('a')).resolves.toBe(1);
    await expect(numberOf('c')).resolves.toBe(3);

    const { items } = await client.posDevices.list({ posId });

    expect(items.map((item) => item.number)).toEqual([1, 2, 3]);
  });

  it('shares no number and no code with one connecting at the same moment', async () => {
    const client = clientAs('org-device-at-once');
    const posId = await posIn(client, 'branch-device-at-once');
    const devices = Array.from({ length: 8 }, (_, index) => `device-${index}`);

    const codes = await Promise.all(devices.map(() => client.tillCredentials.addDevice({ posId })));

    const answers = await Promise.all(
      devices.map((deviceKey, index) => sendCode(base, codes[index]?.code ?? '', { deviceKey })),
    );

    expect(answers.map((answer) => answer.status)).toEqual(devices.map(() => 200));

    const { items } = await client.posDevices.list({ posId });

    expect(items.map((item) => item.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    const { code } = await client.tillCredentials.addDevice({ posId });

    const raced = await Promise.all(
      ['one', 'two', 'three'].map((deviceKey) => sendCode(base, code, { deviceKey })),
    );

    expect(raced.map((answer) => answer.status).toSorted((a, b) => a - b)).toEqual([200, 400, 400]);
  });
});

describe('a till a manager disconnected', () => {
  it('opens nothing until it is set up again with a new code', async () => {
    const client = clientAs('org-device-off');
    const posId = await posIn(client, 'branch-device-off');
    const till = await connectTill(base, client, posId);
    const other = await connectTill(base, client, posId, { deviceKey: 'device-2' });
    const [device] = (await client.posDevices.list({ posId })).items;

    await expect(client.pos.get({ id: posId })).resolves.toMatchObject({ deviceCount: 2 });

    const off = await client.posDevices.disconnect({ id: device?.id ?? '' });

    expect(off).toMatchObject({ number: 1, online: false });
    expect(off.disconnectedAt).toBeInstanceOf(Date);
    await expect(client.pos.list()).resolves.toMatchObject({ items: [{ deviceCount: 1 }] });
    await expect(till.call('/config')).resolves.toEqual(refusal(401, /салсан.*шинэ код/));
    expect((await other.call('/config')).status).toBe(200);

    // The code it was set up with has done its work.
    await expect(sendCode(base, till.code)).resolves.toEqual(refusal(400, /салгасан.*шинэ код/));

    const back = await connectTill(base, client, posId, { model: 'KASS-1B' });
    const config = await back.parse(ClientConfig, '/config');

    expect(config.device).toEqual({ id: device?.id, number: 1 });
    await expect(client.posDevices.list({ posId })).resolves.toMatchObject({
      items: [{ number: 1, model: 'KASS-1B', disconnectedAt: null, online: true }, { number: 2 }],
    });
  });

  it('goes with its POS, and so do the codes not used yet', async () => {
    const client = clientAs('org-device-gone');
    const posId = await posIn(client, 'branch-device-gone');
    const till = await connectTill(base, client, posId);
    const { code } = await client.tillCredentials.addDevice({ posId });

    await client.pos.remove({ id: posId });

    expect((await till.call('/config')).status).toBe(401);
    await expect(sendCode(base, code, { deviceKey: 'device-2' })).resolves.toMatchObject({
      status: 400,
    });
  });
});

describe('the list of tills', () => {
  it('keeps when each was last seen and the version of its app', async () => {
    const orgId = 'org-device-seen';
    const client = clientAs(orgId);
    const posId = await posIn(client, 'branch-device-seen');
    const till = await connectTill(base, client, posId, { platform: 'android', model: 'SM-X200' });

    const seen = async () => (await client.posDevices.list({ posId })).items[0];

    // It was switched off: three minutes pass with nothing from it.
    await withOrg(orgId, (tx) =>
      tx
        .update(posDevices)
        .set({ lastSeenAt: new Date(Date.now() - 3 * MINUTE) })
        .where(eq(posDevices.posId, posId)),
    );
    await expect(seen()).resolves.toMatchObject({ online: false, version: '1.0.0' });

    await till.call('/config/revision', undefined, { 'x-till-version': '1.1.0' });

    const now = await seen();

    expect(now).toMatchObject({ online: true, platform: 'android', version: '1.1.0' });
    expect(Date.now() - (now?.lastSeenAt.getTime() ?? 0)).toBeLessThan(MINUTE);

    // A till that doesn't say its version keeps the one it had.
    await till.call('/config/revision');
    await expect(seen()).resolves.toMatchObject({ version: '1.1.0' });
  });

  it('is its organisation’s, and a token opens no other organisation', async () => {
    const client = clientAs('org-device-mine');
    const posId = await posIn(client, 'branch-device-mine');
    const till = await connectTill(base, client, posId);
    const [device] = (await client.posDevices.list({ posId })).items;
    const stranger = clientAs('org-device-other');

    expect(await statusOf(till.token.replace('org-device-mine', 'org-device-other'))).toBe(401);
    expect(await statusOf('pos_forged')).toBe(401);
    await expect(stranger.posDevices.list({ posId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(stranger.posDevices.disconnect({ id: device?.id ?? '' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(stranger.tillCredentials.addDevice({ posId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await statusOf(till.token)).toBe(200);
  });

  it('is changed only by who manages the settings and works at the place', async () => {
    const orgId = 'org-device-rights';
    const client = clientAs(orgId);
    const posId = await posIn(client, 'branch-device-rights');

    await connectTill(base, client, posId);

    const [device] = (await client.posDevices.list({ posId })).items;
    const id = device?.id ?? '';
    const cashier = clientAs(orgId, [PERMISSIONS.orderView]);
    const elsewhere = clientAs(orgId, undefined, 'manager-elsewhere');

    core.restrict('manager-elsewhere', ['another-branch']);

    await expect(cashier.posDevices.list({ posId })).resolves.toMatchObject({ items: [{ id }] });

    const refused = { code: 'FORBIDDEN' };

    await expect(cashier.tillCredentials.addDevice({ posId })).rejects.toMatchObject(refused);
    await expect(cashier.posDevices.disconnect({ id })).rejects.toMatchObject(refused);
    await expect(elsewhere.tillCredentials.addDevice({ posId })).rejects.toMatchObject(refused);
    await expect(elsewhere.posDevices.disconnect({ id })).rejects.toMatchObject(refused);
    await expect(elsewhere.posDevices.list({ posId })).rejects.toMatchObject(refused);
    await expect(client.pos.get({ id: posId })).resolves.toMatchObject({ deviceCount: 1 });
  });
});
