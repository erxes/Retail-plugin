import { z } from 'zod';
import { inTurn } from '#/db/client.ts';

export const PageInput = {
  cursor: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

export const pageOf = <T extends z.ZodType>(row: T) =>
  z.object({
    data: z.array(row),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
    totalCount: z.number(),
  });

export const paged = <T>(
  rows: T[],
  { cursor, limit }: { cursor?: number | undefined; limit: number },
  totalCount: number,
) => {
  const offset = cursor ?? 0;
  const hasNextPage = rows.length > limit;

  return {
    data: rows.slice(0, limit),
    pageInfo: { hasNextPage, endCursor: hasNextPage ? String(offset + limit) : null },
    totalCount,
  };
};

interface CursorPage<T> {
  data: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

/** Every row a cursor-paged list answers, page after page. */
export const allPages = async <T>(
  page: (cursor?: string) => Promise<CursorPage<T>>,
  cursor?: string,
  found: T[] = [],
): Promise<T[]> => {
  const { data, pageInfo } = await page(cursor);

  for (const row of data) found.push(row);

  return pageInfo.hasNextPage && pageInfo.endCursor
    ? allPages(page, pageInfo.endCursor, found)
    : found;
};

/** Ids core answers for in one call. */
const CHUNK = 100;

/** Calls of one read on their way to core at once: a whole catalog's leaves it room for others. */
const AT_ONCE = 8;

/** What core answers for these ids, asked a hundred at a time. */
export const inChunks = async <T>(
  ids: Iterable<string>,
  read: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> => {
  const unique = [...new Set(ids)];

  const chunks = Array.from({ length: Math.ceil(unique.length / CHUNK) }, (_, index) =>
    unique.slice(index * CHUNK, (index + 1) * CHUNK),
  );

  const lanes = Array.from({ length: Math.min(AT_ONCE, chunks.length) }, (_, lane) =>
    chunks.filter((_chunk, index) => index % AT_ONCE === lane),
  );

  return (await Promise.all(lanes.map((lane) => inTurn(lane, read)))).flat(2);
};
