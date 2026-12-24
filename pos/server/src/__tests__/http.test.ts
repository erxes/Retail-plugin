import { once } from 'node:events';
import { type IncomingMessage, request, type Server } from 'node:http';
import type { Socket } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { createApp } from '#/server.ts';
import { CODE, devices, RETAIL_URL } from './retailApi.ts';
import { PASSWORD } from './retailConfig.ts';
import { startSuite } from './suite.ts';

// The hub over real HTTP, called as browsers call it: on this device, on another one in the store,
// and from a page that isn't the till's.

startSuite();

const ANOTHER_DEVICE = '192.168.1.30';

let hub: Server;

/** Where the next call comes from; by default this device. */
let from: string | undefined;

/** Plays the store's network: the hub sees the call come from `from`. */
const nameSender = (socket: Socket) => {
  if (from) Object.defineProperty(socket, 'remoteAddress', { value: from });
};

beforeAll(async () => {
  hub = createApp().listen(0, '127.0.0.1');
  hub.prependListener('connection', nameSender);
  await new Promise((done) => hub.once('listening', done));
});

beforeEach(() => {
  from = undefined;
});

afterAll(() => {
  hub.close();
});

const portOf = (server: Server) => {
  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('The hub is not on a port');

  return address.port;
};

const Answer = z.object({ json: z.unknown() });

const Refusal = z.object({ code: z.string(), message: z.string() });

/** One call to a procedure, with the headers a browser would send: its status and what it answers. */
const call = async (
  path: string,
  headers: Record<string, string>,
  input: unknown = {},
  method = 'POST',
) => {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request(
      {
        host: '127.0.0.1',
        port: portOf(hub),
        path: `/rpc/${path}`,
        method,
        agent: false,
        headers: { 'content-type': 'application/json', ...headers },
      },
      resolve,
    )
      .once('error', reject)
      .end(method === 'GET' ? undefined : JSON.stringify({ json: input }));
  });

  const chunks: Buffer[] = [];

  for await (const chunk of response) chunks.push(z.instanceof(Buffer).parse(chunk));

  const { json } = Answer.parse(JSON.parse(Buffer.concat(chunks).toString()));

  return { status: response.statusCode, answer: json };
};

const setUp = { url: RETAIL_URL, code: CODE };

describe('who may call the hub', () => {
  it.each([
    ['on the device', '127.0.0.1:3489', 'http://127.0.0.1:3489'],
    ['on the device, by its other name', 'localhost:3489', 'http://localhost:3489'],
    ['in development, through the page’s own server', 'localhost:3489', 'http://127.0.0.1:3488'],
    ['on another device in the store', '192.168.1.20:3489', 'http://192.168.1.20:3489'],
    ['on another device, by its newer address', '[fd00::20]:3489', 'http://[fd00::20]:3489'],
  ])('answers the till open %s', async (_where, host, origin) => {
    await expect(call('configs/list', { host, origin })).resolves.toEqual({
      status: 200,
      answer: [],
    });
  });

  it.each([
    ['another site', '127.0.0.1:3489', 'https://news.test'],
    ['a page of no site', '127.0.0.1:3489', 'null'],
    ['another machine in the store', '192.168.1.20:3489', 'http://192.168.1.50'],
    ['a site whose name points at this device', 'news.test:3489', 'http://news.test:3489'],
    ['a site named like an address', '127.news.test:3489', 'http://127.news.test:3489'],
  ])('refuses %s', async (_who, host, origin) => {
    const { status, answer } = await call('configs/connect', { host, origin }, setUp);

    expect(status).toBe(403);
    expect(Refusal.parse(answer).code).toBe('FORBIDDEN');
    expect(devices.asked).toEqual([]);
  });

  it('refuses a name that points at this device though no page is behind the call', async () => {
    await expect(call('configs/list', { host: 'news.test' })).resolves.toMatchObject({
      status: 403,
    });
  });
});

describe('a call that needs no page’s leave', () => {
  it('does nothing: a browser sends a GET, as for a picture, without saying whose', async () => {
    await expect(
      call('configs/list', { host: '127.0.0.1:3489' }, undefined, 'GET'),
    ).resolves.toMatchObject({ status: 405 });
  });
});

describe('what a POS sells by', () => {
  it('is read from another device only by who is signed in to it there', async () => {
    const page = { host: '192.168.1.20:3489', origin: 'http://192.168.1.20:3489' };
    const posId = 'pos-1';

    await call('configs/connect', { host: 'localhost:3489' }, setUp);
    await expect(
      call('configs/current', { host: 'localhost:3489' }, { posId }),
    ).resolves.toMatchObject({ status: 200 });

    from = ANOTHER_DEVICE;

    for (const path of ['configs/current', 'configs/sync']) {
      for (const authorization of ['', 'Bearer nobody'])
        await expect(call(path, { ...page, authorization }, { posId })).resolves.toMatchObject({
          status: 401,
          answer: { code: 'UNAUTHORIZED' },
        });
    }

    const { token } = z
      .object({ token: z.string() })
      .parse(
        (await call('auth/login', page, { posId, email: 'cashier@shop.test', password: PASSWORD }))
          .answer,
      );

    const authorization = `Bearer ${token}`;

    await expect(
      call('configs/current', { ...page, authorization }, { posId }),
    ).resolves.toMatchObject({ status: 200, answer: { pos: { id: posId } } });
    await expect(
      call('configs/sync', { ...page, authorization }, { posId }),
    ).resolves.toMatchObject({
      status: 200,
    });
    // Another POS's is its own cashiers' to read.
    await expect(
      call('configs/current', { ...page, authorization }, { posId: 'pos-2' }),
    ).resolves.toMatchObject({ status: 401 });
  });
});

describe('signing in from another device', () => {
  it('is checked one at a time, a second after each wrong one, and holds up no one on the device', async () => {
    await call('configs/connect', { host: 'localhost:3489' }, setUp);

    const page = { host: '192.168.1.20:3489', origin: 'http://192.168.1.20:3489' };
    const right = { posId: 'pos-1', email: 'cashier@shop.test', password: PASSWORD };
    const started = Date.now();
    const answered: (number | undefined)[] = [];

    /** Sends a sign-in from `sender`; its answer comes later, in the order they were given. */
    const signIn = async (sender: string | undefined, password: string) => {
      from = sender;

      const connected = once(hub, 'connection');

      const answer = call('auth/login', page, { ...right, password }).then(({ status }) => {
        answered.push(status);

        return Date.now() - started;
      });

      await connected;

      return { answer };
    };

    await signIn(ANOTHER_DEVICE, 'guess-1');
    await signIn('192.168.1.31', 'guess-2');

    const last = await signIn(ANOTHER_DEVICE, PASSWORD);
    const here = await signIn(undefined, PASSWORD);

    // The cashier at the till is in before the first guess is even answered.
    await here.answer;
    expect(answered).toEqual([200]);

    expect(await last.answer).toBeGreaterThanOrEqual(2000);
    expect(answered).toEqual([200, 401, 401, 200]);
  });
});

const signInWith = (letters: number) => ({ posId: 'pos-1', email: 'a'.repeat(letters) });

/** The hub's refusal, or its hanging up while the rest was still being sent. */
const HUNG_UP = /^(413|EPIPE|ECONNRESET)$/;

/** What becomes of a sign-in so long: its status, or how the connection ended. */
const sent = (headers: Record<string, string>, letters: number) =>
  new Promise<string>((resolve) => {
    request({
      host: '127.0.0.1',
      port: portOf(hub),
      path: '/rpc/auth/login',
      method: 'POST',
      agent: false,
      headers: { 'content-type': 'application/json', ...headers },
    })
      .once('response', ({ statusCode }) => resolve(String(statusCode)))
      .once('error', (error) => resolve('code' in error ? String(error.code) : error.message))
      .end(JSON.stringify({ json: signInWith(letters) }));
  });

describe('a call that sends too much', () => {
  it('is cut off past 1 MB, or when it doesn’t say how much', async () => {
    const page = { host: '127.0.0.1:3489' };

    await expect(call('auth/login', page, signInWith(1000))).resolves.toMatchObject({
      status: 400,
    });

    await expect(sent(page, 1_500_000)).resolves.toMatch(HUNG_UP);
    await expect(sent({ ...page, 'transfer-encoding': 'chunked' }, 10)).resolves.toMatch(HUNG_UP);

    await expect(call('configs/list', page)).resolves.toMatchObject({ status: 200 });
  });
});

describe('connecting over HTTP', () => {
  it('is for the device itself, not for another one the till is open on', async () => {
    const page = { host: '192.168.1.20:3489', origin: 'http://192.168.1.20:3489' };

    from = ANOTHER_DEVICE;

    const refused = await call('configs/connect', page, setUp);

    expect(refused.status).toBe(403);
    expect(Refusal.parse(refused.answer).message).toBe(
      'Кассыг зөвхөн апп нь суусан төхөөрөмж дээрээс холбоно',
    );
    expect(devices.asked).toEqual([]);

    const removed = await call('configs/remove', page, { posId: 'pos-1' });

    expect(removed.status).toBe(403);
    expect(Refusal.parse(removed.answer).message).toBe(
      'Кассыг зөвхөн апп нь суусан төхөөрөмж дээрээс хасна',
    );

    // The same device reads what the till shows.
    await expect(call('configs/list', page)).resolves.toMatchObject({ status: 200 });

    from = '::ffff:127.0.0.1';
    await expect(call('configs/connect', { host: 'localhost:3489' }, setUp)).resolves.toEqual({
      status: 200,
      answer: { id: 'pos-1', name: 'Main till' },
    });
  });
});
