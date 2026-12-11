import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { useListFilterParams } from 'erxes-ui';
import { orpc, PLUGIN } from '~/orpc.ts';

export type StockLevel = InferClientOutputs<Client>['stockLevels']['get'];

export const STOCK_LEVEL_TYPE = `${PLUGIN}:stock_level`;

export const useStockLevels = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.stockLevels.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

export const useStockLevel = (id: string) =>
  useQuery(orpc.stockLevels.get.queryOptions({ input: { id } }));
