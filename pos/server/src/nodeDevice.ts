import { DatabaseSync, type SQLOutputValue, type StatementSync } from 'node:sqlite';
import type { Device, SqlValue } from '#/device.ts';

// The hub on Node: the Windows app's hub process, and development. Only main.ts and the tests
// import this file; what the web worker runs must not reach it.

/** Statements kept prepared: the hub has fewer, but one's text varies by how many rows it takes. */
const KEPT = 200;

/** How long to wait for another process still closing the same file, in ms. */
const BUSY_MS = 5000;

const PLATFORMS = new Map<string, Device['platform']>([
  ['win32', 'windows'],
  ['darwin', 'mac'],
]);

const kept = (value: SQLOutputValue): SqlValue => {
  if (typeof value === 'bigint' || value instanceof Uint8Array)
    throw new Error('The hub keeps no big integers or blobs');

  return value;
};

/** The database in `file`, on Node's own SQLite. `close` ends it, for a hub that stops. */
export const nodeDevice = ({
  file,
  model,
  version,
}: {
  file: string;
  model: string;
  version: string;
}): Device & { close: () => void } => {
  const statements = new Map<string, StatementSync>();
  let database: DatabaseSync | undefined;

  const close = () => {
    statements.clear();
    database?.close();
    database = undefined;
  };

  const prepare = (sql: string) => {
    if (!database) throw new Error(`${file} is not open`);

    const statement = database.prepare(sql);

    // Two columns of one name, as a join has, would be one in an object.
    statement.setReturnArrays(true);

    return statement;
  };

  /** The statement ready to run, the one used longest ago given up for it. */
  const prepared = (sql: string) => {
    // A pragma may act while it is prepared, so it is prepared each time.
    if (/^\s*pragma/i.test(sql)) return prepare(sql);

    const statement = statements.get(sql) ?? prepare(sql);

    statements.delete(sql);
    statements.set(sql, statement);

    const [oldest] = statements.keys();

    if (oldest !== undefined && statements.size > KEPT) statements.delete(oldest);

    return statement;
  };

  return {
    platform: PLATFORMS.get(process.platform) ?? 'linux',
    model,
    version,
    open: async () => {
      close();
      // Foreign keys are off until the hub turns them on, as in Android's SQLite.
      database = new DatabaseSync(file, { timeout: BUSY_MS, enableForeignKeyConstraints: false });
    },
    query: async (sql, params) =>
      prepared(sql)
        .all(...params)
        .map((row) => Object.values(row).map(kept)),
    close,
  };
};
