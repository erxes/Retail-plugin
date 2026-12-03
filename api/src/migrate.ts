import { pool } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';

await runMigrations();

await pool.end();
