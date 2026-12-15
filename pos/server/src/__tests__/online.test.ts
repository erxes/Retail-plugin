import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { erxes, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

beforeAll(async () => {
  await runMigrations();
  await db.delete(poses);
});

afterEach(() => {
  erxes.ping = 200;
  vi.useRealTimers();
});

afterAll(() => {
  server.close();
  sqlite.close();
});

describe('whether erxes answers', () => {
  it('tells the till, asking erxes at most every 15 s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    const api = await till();

    expect(await api.sync.status()).toMatchObject({ online: true });

    erxes.ping = 503;

    // Devices polling at once share the last answer.
    expect(await api.sync.status()).toMatchObject({ online: true });

    vi.setSystemTime(Date.now() + 16_000);

    expect(await api.sync.status()).toMatchObject({ online: false });

    // A retail API from before the ping answers 404: it answered, so the till stays online.
    erxes.ping = 404;
    vi.setSystemTime(Date.now() + 16_000);

    expect(await api.sync.status()).toMatchObject({ online: true });
  });
});
