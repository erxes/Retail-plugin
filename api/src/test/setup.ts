import { afterAll } from 'vite-plus/test';
import { makeDatabase } from './databases.ts';

const database = await makeDatabase();

process.env.DATA_URL = database.url;

// Core answers every test file: its catalog and stock are each organisation's.
const { fakeCore } = await import('./core.ts');

fakeCore();

const { runMigrations } = await import('#/db/migrate.ts');

await runMigrations();

afterAll(async () => {
  const { pool } = await import('#/db/client.ts');

  await pool.end();
  await database.drop();
});
