import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { db } from './client.ts';

/** `drizzle/` next to `src/` in development (src/db/) and next to `dist/` in the bundle. */
const migrationsFolder = () => {
  const candidates = ['../../drizzle', '../drizzle'].map((dir) =>
    resolve(import.meta.dirname, dir),
  );

  const found = candidates.find((dir) => existsSync(join(dir, 'meta', '_journal.json')));

  if (!found) throw new Error(`No migrations in ${candidates.join(' or ')}`);

  return found;
};

/** Applies the migrations the database lacks. One hub owns its file, so no lock is needed. */
export const runMigrations = () => migrate(db, { migrationsFolder: migrationsFolder() });
