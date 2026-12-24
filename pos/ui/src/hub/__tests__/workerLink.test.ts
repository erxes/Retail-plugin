// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { createORPCClient } from '@orpc/client';
import type { Client } from '@retail/pos-server';
import { serveWorker } from '@retail/pos-server/worker';
import type { HubStart } from '@retail/pos-server/worker/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { type Native, standInTablet } from '@/test/tabletBridge';

// The page's side of a hub in a web worker. The worker is a stand-in that runs in the page: with the
// hub itself, over a database of Node's, or with one that fails.

const Statement = z.object({ sql: z.string(), params: z.string() });

/** The app's database, in memory. */
const database = (): Native => {
  const file = new DatabaseSync(':memory:');

  return {
    'Till.open': () => undefined,
    'Till.query': (options) => {
      const { sql, params } = Statement.parse(options);
      const values = z.array(z.union([z.string(), z.number(), z.null()])).parse(JSON.parse(params));
      const statement = file.prepare(sql);

      statement.setReturnArrays(true);

      return { rows: JSON.stringify(statement.all(...values)) };
    },
  };
};

/** Starts the till's way to a hub whose worker does `run` with the page's first message. */
const connect = async (
  run: (start: HubStart, worker: EventTarget) => void,
  native: Native = {},
) => {
  standInTablet({ 'Till.info': () => ({ model: 'Tablet', version: '1.4.0' }), ...native });
  vi.stubGlobal(
    'Worker',
    class extends EventTarget {
      postMessage(start: HubStart) {
        run(start, this);
      }
    },
  );
  // The hub in a worker takes the worker's `fetch` for its own.
  vi.stubGlobal('fetch', globalThis.fetch);

  const { workerLink } = await import('../workerLink');

  const hub: Client = createORPCClient(
    workerLink('android', () => ({ authorization: 'Bearer t' })),
  );

  return hub;
};

beforeEach(() => {
  // What the hub logs of a failure is its own to test.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a hub in a web worker', () => {
  it('answers the till from the app’s database', async () => {
    const hub = await connect(serveWorker, database());

    await expect(hub.configs.list()).resolves.toEqual([]);
  });

  it('reaches retail through the app, and refuses in retail’s words', async () => {
    const sent: unknown[] = [];

    const hub = await connect(serveWorker, {
      ...database(),
      'CapacitorHttp.request': (options) => {
        sent.push(options);

        return {
          status: 400,
          headers: { 'content-type': 'application/json' },
          data: { message: 'Код буруу эсвэл хугацаа нь дууссан байна' },
        };
      },
    });

    await expect(
      hub.configs.connect({ url: 'https://shop.example.mn', code: 'K7QF3MWX9P' }),
    ).rejects.toThrow('Код буруу эсвэл хугацаа нь дууссан байна');
    expect(sent).toMatchObject([{ url: 'https://shop.example.mn/pos-client/connect' }]);
  });

  it('fails each call with why when its worker does not load', async () => {
    const hub = await connect((_start, worker) => {
      worker.dispatchEvent(Object.assign(new Event('error'), { message: 'x is not a function' }));
    });

    await expect(hub.configs.list()).rejects.toThrow('x is not a function');
    await expect(hub.configs.list()).rejects.toThrow('x is not a function');
  });

  it('fails with why when the app itself does not answer', async () => {
    const hub = await connect(() => undefined, {
      'Till.info': () => {
        throw new Error('"Till" plugin is not implemented on android');
      },
    });

    await expect(hub.configs.list()).rejects.toThrow('"Till" plugin is not implemented');
  });

  it('fails when it says nothing for a minute, not before', async () => {
    vi.useFakeTimers();

    const hub = await connect(() => undefined);
    let why = '';

    hub.configs.list().catch((error: unknown) => {
      why = String(error);
    });
    await vi.advanceTimersByTimeAsync(59_000);

    expect(why).toBe('');

    await vi.advanceTimersByTimeAsync(2000);

    expect(why).toBe('Error: Касс удаан хугацаанд хариу өгсөнгүй');
  });

  it('goes on for as long as the till is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const hub = await connect(serveWorker, database());

    await hub.configs.list();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    await expect(hub.configs.list()).resolves.toEqual([]);
  });

  it('gets the cashier’s session with each call', async () => {
    const calls: string[] = [];

    const hub = await connect(({ rpc }) => {
      rpc.addEventListener('message', ({ data }) => calls.push(String(data)));
      rpc.start();
    });

    void hub.configs.list().catch(() => undefined);
    await vi.waitFor(() => expect(calls).toHaveLength(1));

    expect(calls[0]).toContain('/configs/list');
    expect(calls[0]).toContain('Bearer t');
  });

  it('fails the calls that wait when it ends', async () => {
    const hub = await connect(({ rpc }) => {
      setTimeout(() => rpc.close(), 20);
    });

    await expect(hub.configs.list()).rejects.toThrow('Касс ажиллаж байгаад зогссон');
  });

  it('goes on after an error once it answers', async () => {
    let worker: EventTarget | undefined;

    const hub = await connect((start, self) => {
      worker = self;
      serveWorker(start);
    }, database());

    await hub.configs.list();
    worker?.dispatchEvent(Object.assign(new Event('error'), { message: 'a timer of the hub’s' }));

    await expect(hub.configs.list()).resolves.toEqual([]);
  });
});
