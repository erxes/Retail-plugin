import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  migrations: { schema: 'public', table: '__drizzle_migrations_retail' },
  tablesFilter: ['retail_*'],
  strict: true,
  verbose: true,
});
