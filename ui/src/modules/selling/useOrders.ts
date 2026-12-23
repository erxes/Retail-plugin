import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { nextCursor } from '~/components/coreCursor.ts';
import { useWorkingPlace } from '~/components/places.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>;

export type Order = Outputs['orders']['get'];

export type OrderRow = Outputs['orders']['list']['items'][number];

export type OrderKind = Order['kind'];

export type OrderStatus = Order['status'];

export type PriceList = Outputs['priceLists']['get'];

export type PriceListRow = Outputs['priceLists']['list']['data'][number];

export const ORDER_TYPE = `${PLUGIN}:order`;

export const PRICE_LIST_TYPE = `${PLUGIN}:price_list`;

export const ACCEPT_TAB = 'accept';

export const DELIVERY_TAB = 'delivery';

/** The order's tab of the trips it went out on, where a failed delivery is put off. */
export const ATTEMPTS_TAB = 'attempts';

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

/**
 * Every order leaving the place the member works now or coming to it, or at all their places. A
 * filter naming a branch (Today's counts open the list so) wins over the place.
 */
export const useOrders = () => {
  const { filter, search } = useListFilterParams();
  const place = useWorkingPlace();
  const at = place && !filter?.includes('"subject.branchId"') ? place : undefined;

  return useInfiniteQuery(
    orpc.orders.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter, at }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

export const usePickLists = (orderId: string) =>
  useQuery(orpc.pickLists.list.queryOptions({ input: { orderId } }));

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
      orpc.trips.key(),
      orpc.pickLists.key(),
      orpc.fulfilment.key(),
      orpc.returns.key(),
      orpc.receipts.key(),
      orpc.credit.key(),
      orpc.payments.key(),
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
