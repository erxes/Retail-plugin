import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { config } from '#/config.ts';

export const sqlite = createClient({ url: config.dataUrl });

export const db = drizzle({ client: sqlite, casing: 'snake_case' });

/** A transaction, or the database itself, for helpers that run in either. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;
