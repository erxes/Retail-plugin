import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { device, type SqlValue } from '#/device.ts';
import { logger } from '#/logger.ts';
import { oneAtATime } from './turns.ts';

// The hub's SQLite, on whatever the hub runs on (`device()`). There is one connection, and a
// transaction holds it whole: every other query waits until it is over. So inside a transaction
// only its own `tx` answers; `db` there would wait for itself.

type Statement = (sql: string, params: SqlValue[]) => Promise<SqlValue[][]>;

const atOnce: Statement = (sql, params) => device().query(sql, params);

/** Drizzle whose statements go through `run`. */
const drizzleOver = (run: Statement) =>
  drizzle(
    async (sql, params: SqlValue[], method) => {
      if (method === 'get') throw new Error('Read rows and take the first: `get` is not answered');

      return { rows: await run(sql, params) };
    },
    undefined,
    { casing: 'snake_case' },
  );

/** One query, or one whole transaction, at a time. */
const turn = oneAtATime();

const database = drizzleOver((sql, params) => turn(() => atOnce(sql, params)));

/** A transaction, or the database itself, for helpers that run in either. */
export type Tx = Omit<typeof database, 'transaction'>;

/**
 * Runs `work` in a transaction: kept when it is done, rolled back when it fails. After a statement
 * that failed it takes no other and is not kept, though `work` goes on: on a full disk SQLite gives
 * the transaction up itself, and a statement run after that would be kept alone. So would one that
 * `work` left behind, which is refused once the transaction is over.
 */
const transaction = <T>(work: (tx: Tx) => Promise<T>): Promise<T> =>
  turn(async () => {
    const statement = oneAtATime();
    let failure: Error | undefined;
    let over = false;

    const run: Statement = (sql, params) =>
      statement(async () => {
        if (failure) throw new Error('The transaction has failed', { cause: failure });

        if (over) throw new Error('The transaction is over');

        try {
          return await atOnce(sql, params);
        } catch (error) {
          failure = error instanceof Error ? error : new Error(String(error));
          throw error;
        }
      });

    await atOnce('begin immediate', []);

    try {
      const done = await work(drizzleOver(run));

      over = true;
      await statement(async () => {
        if (failure) throw failure;

        await atOnce('commit', []);
      });

      return done;
    } catch (error) {
      over = true;
      // Given up by SQLite itself, none is left here.
      await statement(() => atOnce('rollback', [])).catch((left: unknown) => {
        logger.warn({ err: left }, 'no transaction was left to roll back');
      });

      throw error;
    }
  });

export const db: Tx & { transaction: typeof transaction } = Object.assign(database, {
  transaction,
});

/**
 * Opens the database on the device. A till loses its power without a warning, so what is committed
 * is on the disk before the cashier is told.
 */
export const openDatabase = () =>
  turn(async () => {
    await device().open();
    await atOnce('pragma journal_mode = wal', []);
    await atOnce('pragma synchronous = full', []);
    await atOnce('pragma foreign_keys = on', []);
  });
