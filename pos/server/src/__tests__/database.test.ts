import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { config } from '#/config.ts';
import { db, openDatabase, type Tx } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { sessions, thisDevice } from '#/db/schema.ts';
import { useDevice } from '#/device.ts';
import { logger } from '#/logger.ts';
import { nodeDevice } from '#/nodeDevice.ts';
import { deferred } from './deferred.ts';
import migrations from '../../drizzle/migrations.json' with { type: 'json' };

const file = join(tmpdir(), `retail-pos-database-${process.pid}.db`);
const device = nodeDevice({ file, model: 'Test till', version: '1.2.3' });

const remove = () => {
  for (const end of ['', '-wal', '-shm']) rmSync(`${file}${end}`, { force: true });
};

beforeEach(async () => {
  logger.level = config.logLevel;
  remove();
  useDevice(device);
  await openDatabase();
});

afterEach(() => {
  device.close();
  remove();
});

const keys = async (tx: Tx = db) => (await tx.select().from(thisDevice)).map((row) => row.key);

const add = (tx: Tx, key: string) => tx.insert(thisDevice).values({ key });

/** A gate for a test to hold a transaction open at, until it opens it. */
const gate = () => {
  const { promise, resolve } = deferred();

  return { opened: promise, open: resolve };
};

const settled = () => new Promise((done) => setTimeout(done, 20));

describe('a transaction', () => {
  beforeEach(() => runMigrations());

  it('makes another one, and every other query, wait until it is over', async () => {
    const { opened, open } = gate();
    const seen: string[] = [];

    const first = db.transaction(async (tx) => {
      await add(tx, 'one');
      await opened;
      await add(tx, 'two');
    });

    const second = db.transaction(async (tx) => {
      seen.push(`the second sees ${(await keys(tx)).join()}`);
      await add(tx, 'three');
    });

    const read = keys().then((found) => seen.push(`the read sees ${found.join()}`));

    await settled();
    expect(seen).toEqual([]);

    open();
    await Promise.all([first, second, read]);

    expect(seen).toEqual(['the second sees one,two', 'the read sees one,two,three']);
  });

  it('that fails keeps nothing, and lets the next one go on', async () => {
    const failed = db.transaction(async (tx) => {
      await add(tx, 'one');
      throw new Error('No');
    });

    const next = db.transaction((tx) => add(tx, 'two'));

    await expect(failed).rejects.toThrow('No');
    await next;

    expect(await keys()).toEqual(['two']);
  });

  it('that one of several statements at once fails keeps none of them', async () => {
    const same = db.transaction((tx) =>
      Promise.all([add(tx, 'one'), add(tx, 'one'), add(tx, 'two')]),
    );

    await expect(same).rejects.toThrow('Failed query');
    expect(await keys()).toEqual([]);
  });

  it('that a statement failed in takes no other, and is not kept though the work goes on', async () => {
    const [pages] = await db.values<[number]>(sql`pragma page_count`);

    // The disk is full two pages on: SQLite gives the transaction up by itself then.
    await db.run(sql.raw(`pragma max_page_count = ${(pages?.[0] ?? 0) + 2}`));

    const filled = db.transaction(async (tx) => {
      await add(tx, 'one');
      await add(tx, 'x'.repeat(200_000)).catch(() => undefined);

      return add(tx, 'three');
    });

    await expect(filled).rejects.toMatchObject({
      cause: { message: 'The transaction has failed' },
    });

    const swallowed = db.transaction(async (tx) => {
      await add(tx, 'one');
      await add(tx, 'one').catch(() => undefined);
    });

    await expect(swallowed).rejects.toThrow('UNIQUE constraint failed');
    expect(await keys()).toEqual([]);

    // With room again, it goes on.
    await db.run(sql`pragma max_page_count = 1000000`);
    await db.transaction((tx) => add(tx, 'two'));
    expect(await keys()).toEqual(['two']);
  });

  it('refuses a statement left for after its end', async () => {
    const left: Tx[] = [];

    await db.transaction(async (tx) => {
      left.push(tx);
    });

    await expect(Promise.all(left.map((tx) => add(tx, 'late')))).rejects.toMatchObject({
      cause: { message: 'The transaction is over' },
    });
    expect(await keys()).toEqual([]);
  });
});

/** Builds `poses` anew without a column, as drizzle-kit writes a change SQLite can't make in place. */
const REBUILT = {
  folderMillis: Date.now(),
  hash: 'rebuilt',
  sql: [
    'PRAGMA foreign_keys=OFF;',
    `CREATE TABLE __new_poses (id text PRIMARY KEY NOT NULL, name text NOT NULL, token text NOT NULL,
      config text NOT NULL, pulled_at integer NOT NULL)`,
    `INSERT INTO __new_poses (id, name, token, config, pulled_at)
      SELECT id, name, token, config, pulled_at FROM poses`,
    'DROP TABLE poses',
    'ALTER TABLE __new_poses RENAME TO poses',
    'PRAGMA foreign_keys=ON;',
  ],
};

const signIn = async (posId: string) =>
  db.insert(sessions).values({ tokenHash: posId, posId, userId: 'u', createdAt: new Date() });

const signedIn = async () => (await db.select().from(sessions)).map((row) => row.posId);

const addPos = () =>
  db.run(
    sql`insert into poses (id, name, token, config, pulled_at) values ('p', 'P', 't', '{}', 1)`,
  );

describe('migrations', () => {
  it('are applied once, and keep the rows of a table built anew and those that refer to it', async () => {
    await runMigrations();
    // Started again, it has nothing to apply.
    await openDatabase();
    await runMigrations();
    await expect(signIn('nowhere')).rejects.toThrow('Failed query');

    await addPos();
    await signIn('p');

    await runMigrations([...migrations, REBUILT]);

    expect(await signedIn()).toEqual(['p']);
    // Foreign keys hold again after: a POS that isn't there has no cashier, and one gone takes them.
    await expect(signIn('nowhere')).rejects.toThrow('Failed query');
    await db.run(sql`delete from poses`);
    expect(await signedIn()).toEqual([]);
  });

  it('leave the database as it was when one fails', async () => {
    const [first] = migrations;

    if (!first) throw new Error('There are no migrations');

    const broken = {
      ...first,
      sql: ['CREATE TABLE half (id text)', 'CREATE TABLE half (id text)'],
    };

    await expect(runMigrations([broken])).rejects.toThrow('Failed query');
    await expect(db.run(sql`select * from half`)).rejects.toThrow('Failed query');

    await runMigrations();
    expect(await keys()).toEqual([]);
  });
});
