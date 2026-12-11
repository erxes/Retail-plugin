interface CorePage<T> {
  data: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  totalCount?: number;
  totalCapped?: boolean;
}

export const nextCursor = (page: CorePage<unknown>) =>
  page.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? undefined) : undefined;

export const rowsOf = <T>(data: { pages: CorePage<T>[] } | undefined) => ({
  rows: data?.pages.flatMap((page) => page.data) ?? [],
  totalCount: data?.pages[0]?.totalCount,
  totalCapped: data?.pages[0]?.totalCapped ?? false,
});
