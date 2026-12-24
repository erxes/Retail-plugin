import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { openDatabase } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { useDevice } from '#/device.ts';
import { nodeDevice } from '#/nodeDevice.ts';
import migrations from '../../drizzle/migrations.json' with { type: 'json' };
import { answer, CODE, pushed, resetRetailApi, RETAIL_URL, startRetailApi } from './retailApi.ts';
import { config } from './retailConfig.ts';
import { hub } from './till.ts';

// A store's database from before devices had tokens of their own, as the hub before this one made
// it: libSQL ran its two migrations and drizzle recorded them. Its till goes on where it was.

const file = join(tmpdir(), `retail-pos-old-${process.pid}.db`);
const device = nodeDevice({ file, model: 'Test till', version: '1.2.3' });
const SESSION = 'a-session-from-before';
const PAID_AT = Date.now() - 3_600_000;

/** Today as an order's number starts with it: `20261224`. */
const day = new Date().toLocaleDateString('sv').replaceAll('-', '');

/** What the old hub kept: a POS and its config, a cashier signed in, and what it still had to send. */
const makeOldFile = () => {
  const old = new DatabaseSync(file);

  old.exec(
    'CREATE TABLE __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)',
  );

  for (const { sql, hash, folderMillis } of migrations.slice(0, 2)) {
    for (const statement of sql) old.exec(statement);

    old
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run(hash, folderMillis);
  }

  const { device: _device, ...oldConfig } = config();

  old
    .prepare(
      'INSERT INTO poses (id, name, token, config, revision, pulled_at) VALUES (?,?,?,?,?,?)',
    )
    .run('pos-1', 'Main till', 'pos_old', JSON.stringify(oldConfig), 0, PAID_AT);
  old
    .prepare('INSERT INTO sessions (token_hash, pos_id, user_id, created_at) VALUES (?,?,?,?)')
    .run(createHash('sha256').update(SESSION).digest('hex'), 'pos-1', 'cashier-1', PAID_AT);
  old
    .prepare(
      `INSERT INTO orders (id, pos_id, number, status, user_id, total_amount, cash_amount, created_at,
        updated_at, paid_at, sync_state) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      'order-1',
      'pos-1',
      `${day}_0001`,
      'complete',
      'cashier-1',
      400_000,
      400_000,
      PAID_AT,
      PAID_AT,
      PAID_AT,
      'pending',
    );
  old
    .prepare(
      `INSERT INTO order_items (id, order_id, product_id, name, quantity, unit_price, position,
        created_at) VALUES (?,?,?,?,?,?,?,?)`,
    )
    .run('item-1', 'order-1', 'p2', 'p2 - Tea', 1, 400_000, 0, PAID_AT);
  // The old hub took retail's word on its token for a refusal of the cash-up itself.
  old
    .prepare(
      `INSERT INTO covers (id, pos_id, user_id, status, begin_at, end_at, created_at, updated_at,
        sync_state, sync_error) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      'cover-1',
      'pos-1',
      'cashier-1',
      'confirm',
      PAID_AT,
      PAID_AT,
      PAID_AT,
      PAID_AT,
      'refused',
      'Unknown POS token',
    );
  old.close();
};

const remove = () => {
  for (const end of ['', '-wal', '-shm']) rmSync(`${file}${end}`, { force: true });
};

const server = startRetailApi();

beforeAll(async () => {
  remove();
  makeOldFile();
  resetRetailApi();
  useDevice(device);
  await openDatabase();
  await runMigrations();
});

afterAll(() => {
  server.close();
  device.close();
  remove();
});

/** The cashier the old hub had signed in. */
const cashier = hub(SESSION);

describe('a database the hub before this one kept', () => {
  it('opens with its POS, cashier and orders, and its till sells on', async () => {
    expect(await hub().configs.list()).toMatchObject([{ id: 'pos-1', name: 'Main till' }]);
    expect(await cashier.auth.currentUser()).toMatchObject({ id: 'cashier-1' });
    expect(await cashier.orders.detail({ id: 'order-1' })).toMatchObject({
      number: `${day}_0001`,
      totalAmount: 400_000,
      items: [{ name: 'p2 - Tea', quantity: 1 }],
    });

    // It was the place's one till, so it still counts as the first.
    expect(await cashier.orders.save({ items: [{ productId: 'p1', quantity: 1 }] })).toMatchObject({
      number: `${day}_0002`,
    });
  });

  it('says it is disconnected: no retail knows the token it had', async () => {
    expect(await cashier.sync.status()).toMatchObject({
      connection: 'disconnected',
      pending: 1,
      coversWaiting: 1,
    });
    await expect(cashier.configs.sync({ posId: 'pos-1' })).rejects.toMatchObject({
      code: 'DEVICE_DISCONNECTED',
    });
  });

  it('sends what waited once the device is connected with a code for the same POS', async () => {
    answer.body = { ...config(), device: { id: 'device-2', number: 2 } };

    await hub().configs.connect({ url: RETAIL_URL, code: CODE });
    await vi.waitFor(() => expect(pushed.covers).toHaveLength(1));

    expect(pushed.orders).toMatchObject([{ id: 'order-1', number: `${day}_0001` }]);
    expect(pushed.covers).toMatchObject([{ id: 'cover-1', status: 'confirm' }]);
    expect(await cashier.sync.status()).toMatchObject({ connection: 'online', pending: 0 });

    // Retail made it the POS's second till.
    expect(await cashier.orders.save({ items: [{ productId: 'p1', quantity: 1 }] })).toMatchObject({
      number: `${day}_2.0001`,
    });
  });
});
