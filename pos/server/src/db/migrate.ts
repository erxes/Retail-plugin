import { sql } from 'drizzle-orm';
import migrations from '../../drizzle/migrations.json' with { type: 'json' };
import { db } from './client.ts';
import { inTurn } from './turns.ts';

type Migration = (typeof migrations)[number];

/** Where drizzle's own migrators record what a database has had, as they do: an old one goes on. */
const applied = sql.identifier('__drizzle_migrations');

const apply = (migration: Migration) =>
  db.transaction(async (tx) => {
    await inTurn(migration.sql, (statement) => tx.run(sql.raw(statement)));
    await tx.run(
      sql`insert into ${applied} ("hash", "created_at") values (${migration.hash}, ${migration.folderMillis})`,
    );
  });

/**
 * Applies the migrations the database lacks, each whole or not at all. They come in one file
 * (`writeMigrations.ts`), as a tablet's hub has no folder to read them from.
 */
export const runMigrations = async (all: Migration[] = migrations) => {
  await db.run(
    sql`create table if not exists ${applied} (id serial primary key, hash text not null, created_at numeric)`,
  );

  const [last] = await db.values<[number]>(
    sql`select created_at from ${applied} order by created_at desc limit 1`,
  );

  const missing = all.filter((migration) => !last || last[0] < migration.folderMillis);

  if (!missing.length) return;

  // A table is changed by building it anew and dropping the old one, which with foreign keys on
  // deletes every row that refers to it. They can't be turned off inside a transaction.
  await db.run(sql`pragma foreign_keys = off`);

  try {
    await inTurn(missing, apply);
  } finally {
    await db.run(sql`pragma foreign_keys = on`);
  }
};
