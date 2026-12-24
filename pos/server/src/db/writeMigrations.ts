import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';

// `pnpm db:generate` runs this after drizzle-kit: the migrations in one file the hub imports, for a
// device where it has no file system to read them from. `tools/check-generated.ts` gives the folder.

const [migrationsFolder = 'drizzle'] = process.argv.slice(2);

const migrations = readMigrationFiles({ migrationsFolder }).map(({ sql, folderMillis, hash }) => ({
  sql,
  folderMillis,
  hash,
}));

writeFileSync(
  join(migrationsFolder, 'migrations.json'),
  `${JSON.stringify(migrations, null, 2)}\n`,
);
