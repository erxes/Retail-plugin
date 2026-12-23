import { sql, type SQLWrapper } from 'drizzle-orm';

/** Whether a column is one of these ids, sent as one array: a list as long as a catalog fits. */
export const isAmong = (column: SQLWrapper, ids: Iterable<string>) =>
  sql<boolean>`${column} = any(${sql.param([...ids])}::text[])`;
