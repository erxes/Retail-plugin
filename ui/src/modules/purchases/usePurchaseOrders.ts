import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { useListFilterParams } from 'erxes-ui';
import { withStatus } from '~/components/StatusBoard.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>['purchaseOrders'];

export type PurchaseOrder = Outputs['get'];

export type PurchaseOrderRow = Outputs['list']['items'][number];

export type PurchaseStatus = PurchaseOrder['status'];

export const CURRENCY = 'MNT';

export const PURCHASE_ORDER_TYPE = `${PLUGIN}:purchase_order`;

export const usePurchaseOrders = (status?: PurchaseStatus) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.purchaseOrders.list.infiniteOptions({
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

export const usePurchaseOrder = (id: string) =>
  useQuery(orpc.purchaseOrders.get.queryOptions({ input: { id } }));
