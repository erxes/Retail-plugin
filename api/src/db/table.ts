import { randomUUID } from 'node:crypto';
import { pgTableCreator, text } from 'drizzle-orm/pg-core';

export const table = pgTableCreator((name) => `retail_${name}`);

export const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => randomUUID());
