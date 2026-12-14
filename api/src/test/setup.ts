import { afterAll } from 'vite-plus/test';
import { makeDatabase } from './databases.ts';

const database = await makeDatabase();

process.env.DATA_URL = database.url;

const { runMigrations } = await import('#/db/migrate.ts');

await runMigrations();

afterAll(async () => {
  const { pool } = await import('#/db/client.ts');

  await pool.end();
  await database.drop();
});
