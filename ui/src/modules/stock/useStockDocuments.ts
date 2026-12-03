import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { useListFilterParams } from 'erxes-ui';
import { withStatus } from '~/components/StatusBoard.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>['stockDocuments'];

export type StockDocument = Outputs['get'];

export const STOCK_DOCUMENT_TYPE = `${PLUGIN}:stock_document`;

export const useStockDocuments = (status?: StockDocument['status']) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.stockDocuments.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor,
        search,
        filter: withStatus(filter, status),
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

export const useStockDocument = (id: string) =>
  useQuery(orpc.stockDocuments.get.queryOptions({ input: { id } }));
