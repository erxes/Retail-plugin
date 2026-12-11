import { z } from 'zod';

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
