import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` writes a SQL migration from changes in src/db/schema.ts, then all of them into
// drizzle/migrations.json, which the hub imports and applies on startup (src/db/migrate.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  verbose: true,
});
