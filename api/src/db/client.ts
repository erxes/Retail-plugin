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

type Work = () => Promise<void>;

const later = new WeakMap<Tx, Work[]>();

/** Runs `work` once the transaction `tx` belongs to commits; one that fails never runs it. */
export const afterCommit = (tx: Tx, work: Work) => {
  const queue = later.get(tx);

  if (!queue) throw new Error('afterCommit needs a transaction withOrg opened');

  queue.push(work);
};

/** A transaction in an organisation, its row-level security set; then what waits on its commit. */
export const withOrg = async <T>(orgId: string, fn: (tx: Tx) => Promise<T>) => {
  const queue: Work[] = [];

  const result = await db.transaction(async (tx) => {
    later.set(tx, queue);
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);

    return fn(tx);
  });

  await queue.reduce<Promise<void>>((done, work) => done.then(work), Promise.resolve());

  return result;
};

/** Runs `work` on each item in turn, so one transaction's queries never overlap. */
export const inTurn = async <T, R>(items: T[], work: (item: T) => Promise<R>) => {
  const results: R[] = [];

  await items.reduce(async (done, item) => {
    await done;
    results.push(await work(item));
  }, Promise.resolve());

  return results;
};
