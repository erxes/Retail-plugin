import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>;

export type Order = Outputs['orders']['get'];

export type OrderRow = Outputs['orders']['list']['data'][number];

export type OrderKind = Order['kind'];

export type OrderStatus = Order['status'];

export type PriceList = Outputs['priceLists']['get'];

export type PriceListRow = Outputs['priceLists']['list']['data'][number];

export const ORDER_TYPE = `${PLUGIN}:order`;

export const PRICE_LIST_TYPE = `${PLUGIN}:price_list`;

export const PAYMENT_TAB = 'payment';

export const CURRENCY = 'MNT';

export const ORDER_STATUSES: OrderStatus[] = [
  'draft',
  'confirmed',
  'paid',
  'returned',
  'cancelled',
];

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

export const useOrders = (kind: OrderKind) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.orders.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ kind, cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useOrder = (id: string) => useQuery(orpc.orders.get.queryOptions({ input: { id } }));

export const usePriceLists = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.priceLists.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const usePriceList = (id: string) =>
  useQuery(orpc.priceLists.get.queryOptions({ input: { id } }));

export const useSellingRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [
      orpc.orders.key(),
      orpc.returns.key(),
      orpc.receipts.key(),
      orpc.credit.key(),
      orpc.priceLists.key(),
      orpc.stock.key(),
      orpc.points.key(),
      orpc.coupons.key(),
      orpc.vouchers.key(),
      orpc.dashboard.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
};
