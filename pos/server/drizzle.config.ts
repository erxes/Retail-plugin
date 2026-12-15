import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` writes a SQL migration from changes in src/db/schema.ts.
// The hub applies pending migrations on startup (src/db/migrate.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  verbose: true,
});
