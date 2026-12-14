import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BadgeProps, useListFilterParams } from 'erxes-ui';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>;

export type Trip = Outputs['trips']['get'];

export type TripRow = Outputs['trips']['list']['items'][number];

export type TripStop = Trip['stops'][number];

type TripStatus = Trip['status'];

export const TRIP_TYPE = `${PLUGIN}:trip`;

/** The trip panel's tab that puts accepted orders on it. */
export const ADD_TAB = 'add-orders';

export const TRIP_STATUSES: TripStatus[] = ['planned', 'loaded', 'done'];

export const TRIP_STATUS_INFO: Record<
  TripStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  planned: { key: 'trip-planned', label: 'Planned', variant: 'info' },
  loaded: { key: 'trip-loaded', label: 'On the road', variant: 'warning' },
  done: { key: 'trip-done', label: 'Done', variant: 'success' },
};

export const GRAMS_PER_KG = 1000;

export const useTrips = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.trips.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

export const useTrip = (id: string) => useQuery(orpc.trips.get.queryOptions({ input: { id } }));

/** A trip moves its orders along: their stock, credit and the board change with it. */
export const useTripsRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [
      orpc.trips.key(),
      orpc.orders.key(),
      orpc.pickLists.key(),
      orpc.fulfilment.key(),
      orpc.stock.key(),
      orpc.credit.key(),
      orpc.returns.key(),
      orpc.dashboard.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
};
