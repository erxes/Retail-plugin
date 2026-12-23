import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BadgeProps, useListFilterParams } from 'erxes-ui';
import { orpc, PLUGIN } from '~/orpc.ts';
import { useWorkingPlace } from '~/components/places.tsx';

type Outputs = InferClientOutputs<Client>;

export type Trip = Outputs['trips']['get'];

export type TripRow = Outputs['trips']['list']['items'][number];

export type TripStop = Trip['stops'][number];

type TripStatus = Trip['status'];

export const TRIP_TYPE = `${PLUGIN}:trip`;

/** The trip panel's tab that puts accepted orders on it. */
export const ADD_TAB = 'add-orders';

/** The trip's tab for what its driver hands over: cash counted in, goods still to come back. */
export const SETTLE_TAB = 'settle';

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

export type FailReason = NonNullable<TripStop['failReason']>;

export const FAIL_REASONS: FailReason[] = [
  'closed',
  'no_answer',
  'wrong_address',
  'vehicle',
  'postponed',
  'cannot_pay',
  'other',
];

export const FAIL_INFO: Record<FailReason, { key: string; label: string }> = {
  closed: { key: 'fail-closed', label: 'Shop closed' },
  no_answer: { key: 'fail-no-answer', label: 'No one answers' },
  wrong_address: { key: 'fail-wrong-address', label: 'Wrong address' },
  vehicle: { key: 'fail-vehicle', label: 'Vehicle held up' },
  postponed: { key: 'fail-postponed', label: 'The shop put it off' },
  cannot_pay: { key: 'fail-cannot-pay', label: 'Cannot pay' },
  other: { key: 'fail-other', label: 'Other' },
};

export const useTrips = () => {
  const { filter, search } = useListFilterParams();
  const branchId = useWorkingPlace();

  return useInfiniteQuery(
    orpc.trips.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter, branchId }),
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
