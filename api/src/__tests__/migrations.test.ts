import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Client } from 'pg';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '#/config.ts';
import { makeDatabase } from '#/test/databases.ts';

const folder = new URL('../../drizzle', import.meta.url).pathname;

const migrations = readMigrationFiles({ migrationsFolder: folder });

const { entries } = z
  .object({ entries: z.array(z.object({ tag: z.string() })) })
  .parse(JSON.parse(readFileSync(`${folder}/meta/_journal.json`, 'utf8')));

/** The database as an older release left it: the migrations before `tag`, recorded as applied. */
const migrateBefore = async (client: Client, tag: string) => {
  const applied = migrations.slice(
    0,
    entries.findIndex((entry) => entry.tag === tag),
  );

  await client.query(applied.flatMap((migration) => migration.sql).join('\n;\n'));
  await client.query(
    'create table __drizzle_migrations_retail (id serial primary key, hash text not null, created_at bigint)',
  );

  for (const migration of applied)
    await client.query(
      'insert into __drizzle_migrations_retail (hash, created_at) values ($1, $2)',
      [migration.hash, migration.folderMillis],
    );
};

/** `pnpm db:migrate` on that database, as the plugin's role. */
const migrate = async (url: string) => {
  const child = spawn(process.execPath, ['src/migrate.ts'], {
    cwd: new URL('../..', import.meta.url),
    env: {
      DATA_URL: url,
      CORE_URL: config.coreUrl,
      PLUGIN_SECRET: config.pluginSecret,
      LOG_LEVEL: 'silent',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  let errors = '';

  child.stderr.on('data', (chunk: Buffer) => {
    errors += chunk.toString();
  });

  const [code] = z
    .tuple([z.number().nullable()])
    .rest(z.unknown())
    .parse(await once(child, 'close'));

  return { code, errors };
};

/** What an organisation had before the warehouse flow: orders paid and confirmed, a shop's credit. */
const olderRows = (orgId: string) => `
  select set_config('app.org_id', '${orgId}', false);
  insert into retail_products (id, org_id, code, name, price, created_by)
    values ('${orgId}-water', '${orgId}', 'W', 'Water', 65000, 'u-1');
  insert into retail_companies (id, org_id, primary_name, created_by)
    values ('${orgId}-shop', '${orgId}', 'Shop', 'u-1');
  insert into retail_orders (id, org_id, number, kind, status, branch_id, company_id, total, created_by, confirmed_at, paid_at)
    values ('${orgId}-paid', '${orgId}', 'O-1', 'rep', 'paid', 'br-1', '${orgId}-shop', 650000, 'u-1', '2026-12-01', '2026-12-02'),
           ('${orgId}-confirmed', '${orgId}', 'O-2', 'rep', 'confirmed', 'br-1', '${orgId}-shop', 455000, 'u-1', '2026-12-03', null);
  insert into retail_order_lines (id, org_id, order_id, position, product_id, quantity, unit_price, amount)
    values ('${orgId}-l1', '${orgId}', '${orgId}-paid', 0, '${orgId}-water', 10, 65000, 650000),
           ('${orgId}-l2', '${orgId}', '${orgId}-confirmed', 0, '${orgId}-water', 7, 65000, 455000);
  insert into retail_b2b_stores (id, org_id, company_id, status, requested_credit_limit, credit_limit, credit_days, created_by)
    values ('${orgId}-store', '${orgId}', '${orgId}-shop', 'active', 3000000, 3000000, 14, 'u-1');
  insert into retail_zones (id, org_id, code, name, branch_id, vehicle, plate)
    values ('${orgId}-zone', '${orgId}', 'TUV', 'Center', 'br-1', 'Porter', ' una 12-34 ');
`;

const rowsOf = async (client: Client, orgId: string) => {
  await client.query(`select set_config('app.org_id', $1, false)`, [orgId]);

  const lines = await client.query(
    'select id, quantity::float8 as quantity, requested_quantity::float8 as requested from retail_order_lines order by id',
  );

  const orders = await client.query(
    'select id, status, accepted_at is not null as accepted, shipped_at is not null as shipped, delivered_at is not null as delivered from retail_orders order by id',
  );

  const stores = await client.query(
    'select credit_limit::float8 as limit, requested_credit_limit::float8 as requested from retail_b2b_stores',
  );

  const vehicles = await client.query(
    'select plate, (select count(*)::int from retail_zones where vehicle_id = vehicle.id) as zones from retail_vehicles vehicle',
  );

  return { lines: lines.rows, orders: orders.rows, stores: stores.rows, vehicles: vehicles.rows };
};

describe('migrations', () => {
  it(
    'carry every organisation’s orders, lines, credit and vehicles into the warehouse flow',
    { timeout: 60_000 },
    async () => {
      const database = await makeDatabase();
      const client = new Client({ connectionString: database.url });

      await client.connect();

      try {
        await migrateBefore(client, '0019_warehouse_flow');
        await client.query(olderRows('org-a'));
        await client.query(olderRows('org-b'));

        expect(await migrate(database.url)).toEqual({ code: 0, errors: '' });

        for (const orgId of ['org-a', 'org-b'])
          expect(await rowsOf(client, orgId)).toEqual({
            lines: [
              { id: `${orgId}-l1`, quantity: 10, requested: 10 },
              { id: `${orgId}-l2`, quantity: 7, requested: 7 },
            ],
            orders: [
              {
                id: `${orgId}-confirmed`,
                status: 'shipped',
                accepted: true,
                shipped: true,
                delivered: false,
              },
              {
                id: `${orgId}-paid`,
                status: 'delivered',
                accepted: true,
                shipped: true,
                delivered: true,
              },
            ],
            stores: [{ limit: 300_000_000, requested: 300_000_000 }],
            vehicles: [{ plate: 'UNA 12-34', zones: 1 }],
          });

        const forced = await client.query(
          "select relname from pg_class where relname in ('retail_orders', 'retail_order_lines', 'retail_zones') and not relforcerowsecurity",
        );

        expect(forced.rows).toEqual([]);
      } finally {
        await client.end();
        await database.drop();
      }
    },
  );
});
