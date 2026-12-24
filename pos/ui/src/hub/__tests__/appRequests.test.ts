import type { AppRequest } from '@retail/pos-server/worker/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { type Native, standInTablet } from '@/test/tabletBridge';

/** What the page answers the hub, with `native` for the app around it. */
const ask = async (native: Native, request: AppRequest) => {
  standInTablet(native);

  const { answerOf } = await import('../appRequests');

  return answerOf(request);
};

const failing = (why: string) => () => {
  throw new Error(why);
};

const REQUEST = {
  url: 'https://shop.example.mn/pos-client/orders',
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: 'Bearer t' },
  body: '{"orders":[]}',
  timeoutMs: 5000,
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a call the hub makes over HTTP', () => {
  it('goes out as it is, its answer’s JSON back as text', async () => {
    const sent: unknown[] = [];

    const answer = await ask(
      {
        'CapacitorHttp.request': (options) => {
          sent.push(options);

          return {
            status: 200,
            headers: { 'content-type': 'application/json' },
            // Android has read the JSON by the time the page gets it.
            data: { orders: [{ clientId: 'o1', id: 'r1' }] },
          };
        },
      },
      { id: 7, kind: 'http', request: REQUEST },
    );

    expect(sent).toMatchObject([
      {
        url: REQUEST.url,
        method: 'POST',
        headers: REQUEST.headers,
        data: REQUEST.body,
        connectTimeout: 5000,
        readTimeout: 5000,
      },
    ]);
    expect(answer).toEqual({
      id: 7,
      kind: 'http',
      answer: {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: '{"orders":[{"clientId":"o1","id":"r1"}]}',
      },
    });
  });

  it('keeps an answer that is no JSON as it came', async () => {
    const answer = await ask(
      {
        'CapacitorHttp.request': () => ({ status: 502, headers: {}, data: '<h1>Bad gateway</h1>' }),
      },
      { id: 1, kind: 'http', request: REQUEST },
    );

    expect(answer).toMatchObject({ answer: { status: 502, body: '<h1>Bad gateway</h1>' } });
  });

  it('is given up after its time, even while Android still waits', async () => {
    const answer = ask(
      { 'CapacitorHttp.request': () => new Promise(() => undefined) },
      { id: 3, kind: 'http', request: REQUEST },
    );

    await vi.advanceTimersByTimeAsync(4900);

    const early = await Promise.race([answer, Promise.resolve('still waiting')]);

    expect(early).toBe('still waiting');

    await vi.advanceTimersByTimeAsync(200);

    await expect(answer).resolves.toEqual({
      id: 3,
      kind: 'failed',
      error: 'No answer in 5000 ms',
    });
  });

  it('says why it reached nothing', async () => {
    await expect(
      ask(
        { 'CapacitorHttp.request': failing('Unable to resolve host "shop.example.mn"') },
        { id: 4, kind: 'http', request: REQUEST },
      ),
    ).resolves.toEqual({
      id: 4,
      kind: 'failed',
      error: 'Unable to resolve host "shop.example.mn"',
    });
  });
});

describe('the hub’s database', () => {
  it('is opened, and says when it can’t be', async () => {
    await expect(ask({ 'Till.open': () => undefined }, { id: 1, kind: 'open' })).resolves.toEqual({
      id: 1,
      kind: 'opened',
    });

    vi.resetModules();
    await expect(
      ask({ 'Till.open': failing('database or disk is full') }, { id: 2, kind: 'open' }),
    ).resolves.toEqual({
      id: 2,
      kind: 'failed',
      error: 'database or disk is full',
    });
  });

  it('gets a statement with its values as JSON, and gives its rows', async () => {
    const sent: unknown[] = [];

    const answer = await ask(
      {
        'Till.query': (statement) => {
          sent.push(statement);

          return { rows: '[["p1",4.5,null]]' };
        },
      },
      { id: 5, kind: 'query', sql: 'select ?', params: '["p1",4.5,null]' },
    );

    expect(sent).toEqual([{ sql: 'select ?', params: '["p1",4.5,null]' }]);
    expect(answer).toEqual({ id: 5, kind: 'rows', rows: '[["p1",4.5,null]]' });
  });
});
