import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { config, PLUGIN } from '#/config.ts';
import { logger } from '#/logger.ts';
import * as schema from './schema.ts';

export const pool = new Pool({ connectionString: config.dataUrl, application_name: PLUGIN });

pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});

export const db = drizzle({ client: pool, schema, casing: 'snake_case' });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const withOrg = <T>(orgId: string, fn: (tx: Tx) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);

    return fn(tx);
  });

/** Runs `work` on each item in turn, so one transaction's queries never overlap. */
export const inTurn = async <T, R>(items: T[], work: (item: T) => Promise<R>) => {
  const results: R[] = [];

  await items.reduce(async (done, item) => {
    await done;
    results.push(await work(item));
  }, Promise.resolve());

  return results;
};
