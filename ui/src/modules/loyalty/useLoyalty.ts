import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>;

export type Coupon = Outputs['coupons']['get'];

export type Voucher = Outputs['vouchers']['get'];

export type Member = Outputs['points']['members']['data'][number];

export const COUPON_TYPE = `${PLUGIN}:coupon`;

export const VOUCHER_TYPE = `${PLUGIN}:voucher`;

export const MEMBER_TYPE = `${PLUGIN}:member`;

export const CURRENCY = 'MNT';

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

export const useCoupons = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.coupons.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useCoupon = (id: string) => useQuery(orpc.coupons.get.queryOptions({ input: { id } }));

export const useVouchers = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.vouchers.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useVoucher = (id: string) =>
  useQuery(orpc.vouchers.get.queryOptions({ input: { id } }));

export const useMembers = () => {
  const { search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.points.members.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const usePointMoves = (customerId: string) =>
  useInfiniteQuery(
    orpc.points.moves.infiniteOptions({
      input: (cursor: string | undefined) => ({ customerId, cursor: offsetOf(cursor) }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );

export const usePointBalance = (customerId: string) =>
  useQuery(orpc.points.balance.queryOptions({ input: { customerId } }));

export const useLoyaltyRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.coupons.key(), orpc.vouchers.key(), orpc.points.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};
