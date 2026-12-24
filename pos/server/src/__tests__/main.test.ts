import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { afterAll, afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import type { Client } from '#/router.ts';
import { deferred } from './deferred.ts';
import { posApi, startPosApi, TAXPAYER } from './posApi.ts';
import { answer, CODE, RETAIL_URL, startRetailApi } from './retailApi.ts';
import { config, PASSWORD } from './retailConfig.ts';

// The hub as the Windows app and `pnpm dev:pos` run it: a process of its own, told by its env.

const dir = mkdtempSync(join(tmpdir(), 'retail-pos-main-'));
const started: ChildProcessWithoutNullStreams[] = [];

writeFileSync(join(dir, 'index.html'), '<title>The till</title>');

afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** A port nothing has now. */
const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  await new Promise((done) => server.close(done));

  return address && typeof address === 'object' ? address.port : 0;
};

/** Runs `file` in Node with the hub's env, and what it logs. */
const run = (file: string, env: Record<string, string>) => {
  const child = spawn(process.execPath, [file], {
    cwd: resolve(import.meta.dirname, '../..'),
    env: { DATA_FILE: join(dir, 'pos.db'), UI_DIR: dir, LOG_LEVEL: 'info', ...env },
  });

  const logged: string[] = [];

  child.stdout.on('data', (chunk) => logged.push(String(chunk)));
  started.push(child);

  return { child, log: () => logged.join('') };
};

const startHub = (env: Record<string, string>) => run('src/main.ts', env);

const isUp = (port: number) =>
  vi.waitFor(async () => (await fetch(`http://127.0.0.1:${port}/health`)).json(), 20_000);

// A process takes its time to start on a busy machine.
describe('the hub’s process', { timeout: 60_000 }, () => {
  it('answers /health once it is up, serves the till, and stops when told to', async () => {
    const port = await freePort();
    const hub = startHub({ PORT: String(port) });

    await expect(isUp(port)).resolves.toEqual({ ok: true });

    // The till routes in the browser: every page of it is its index.html.
    for (const path of ['/', '/history/1']) {
      const page = await fetch(`http://127.0.0.1:${port}${path}`);

      await expect(page.text()).resolves.toBe('<title>The till</title>');
      expect(page.headers.get('x-frame-options')).toBe('DENY');
    }

    hub.child.kill('SIGTERM');
    await expect(once(hub.child, 'exit')).resolves.toEqual([0, null]);
  });

  it('is over only once the calls it was on are answered', async () => {
    const shop = await startPosApi();
    const answering = deferred();
    const base = config();

    onTestFinished(shop.close);
    onTestFinished(() => {
      startRetailApi().close();
    });
    answer.body = {
      ...base,
      pos: { ...base.pos, issueEbarimt: true },
      ebarimt: { ...TAXPAYER, posApiUrl: shop.url },
    };

    const port = await freePort();
    const hub = startHub({ PORT: String(port), DATA_FILE: join(dir, 'stops.db') });
    const session: { token?: string } = {};

    const till: Client = createORPCClient(
      new RPCLink({
        url: `http://127.0.0.1:${port}/rpc`,
        headers: (): Record<string, string> =>
          session.token ? { authorization: `Bearer ${session.token}` } : {},
      }),
    );

    await isUp(port);
    await till.configs.connect({ url: RETAIL_URL, code: CODE });
    session.token = (
      await till.auth.login({ posId: 'pos-1', email: 'cashier@shop.test', password: PASSWORD })
    ).token;

    // A screen's live stream, which never ends on its own, is open too.
    const changes = await till.orders.watch();
    const { id } = await till.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await till.orders.addPayment({ id, cashAmount: 400_000 });
    posApi.control.held = answering.promise;

    const settled = till.orders.settle({ id });

    await vi.waitFor(() => expect(posApi.puts).toHaveLength(1));

    hub.child.kill('SIGTERM');
    // It takes no more calls, but the tax receipt is still on its way.
    await vi.waitFor(() =>
      expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow('fetch failed'),
    );
    expect(hub.child.exitCode).toBeNull();

    answering.resolve();
    await expect(settled).resolves.toMatchObject({ id, status: 'complete' });
    // Well before the 12 s it may take: the stream open is not waited for.
    await vi.waitFor(() => expect(hub.child.exitCode).toBe(0), 8000);
    await changes.return(undefined).catch(() => undefined);

    const again = startHub({ PORT: String(port), DATA_FILE: join(dir, 'stops.db') });

    await isUp(port);
    await expect(till.receipts.ofOrder({ orderId: id })).resolves.toMatchObject([
      { status: 'success', billId: 'bill-1' },
    ]);
    again.child.kill('SIGTERM');
  });

  it('ends with why when another program has the port, or the port is no port', async () => {
    const other = createServer().listen(0, '127.0.0.1');

    await once(other, 'listening');

    const address = other.address();
    const taken = address && typeof address === 'object' ? address.port : 0;
    const refused = startHub({ PORT: String(taken) });

    await expect(once(refused.child, 'exit')).resolves.toEqual([1, null]);
    expect(refused.log()).toContain('EADDRINUSE');
    other.close();

    const none = startHub({ PORT: '0' });

    await expect(once(none.child, 'exit')).resolves.toEqual([1, null]);
    expect(none.log()).toContain('at PORT');
  });

  it('stops by itself once the program that started it is gone', async () => {
    const port = await freePort();
    const parent = join(dir, 'parent.mjs');

    writeFileSync(
      parent,
      `import { spawn } from 'node:child_process';
      spawn(process.execPath, ['src/main.ts'], { stdio: 'ignore' });
      setInterval(() => {}, 1000);`,
    );

    const app = run(parent, { PORT: String(port) });

    await isUp(port);
    app.child.kill('SIGKILL');

    await vi.waitFor(
      () => expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow('fetch failed'),
      {
        timeout: 20_000,
        interval: 200,
      },
    );
  });
});
