import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>['returns'];

export type Return = Outputs['get'];

export type ReturnRow = Outputs['list']['data'][number];

export type ReturnableLine = Outputs['returnable'][number];

export type ReturnStatus = Return['status'];

export type ReturnReason = Return['lines'][number]['reason'];

export type RefundMethod = Return['refundMethod'];

export const RETURN_TYPE = `${PLUGIN}:return`;

export const REJECT_TAB = 'reject';

/** The return's tab where a keeper counts its goods in: fit for sale, damaged, missing. */
export const CHECK_TAB = 'count-in';

export const RETURN_STATUSES: ReturnStatus[] = ['requested', 'approved', 'received', 'rejected'];

export const RETURN_REASONS: ReturnReason[] = [
  'damaged',
  'expired',
  'wrong_item',
  'unwanted',
  'other',
];

export const REFUND_METHODS: RefundMethod[] = ['cash', 'card', 'mobile', 'credit'];

export const restocks = (reason: ReturnReason) => reason !== 'damaged' && reason !== 'expired';

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

export const useReturns = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.returns.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useReturn = (id: string) => useQuery(orpc.returns.get.queryOptions({ input: { id } }));

export const useReturnable = (orderId: string, exceptReturnId?: string) =>
  useQuery({
    ...orpc.returns.returnable.queryOptions({ input: { orderId, exceptReturnId } }),
    enabled: orderId !== '',
  });

export const useReturnRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [
      orpc.returns.key(),
      orpc.orders.key(),
      orpc.receipts.key(),
      orpc.stock.key(),
      orpc.points.key(),
      orpc.credit.key(),
      orpc.dashboard.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
};

export const useReturnLabels = () => {
  const { t } = useTranslation('retail');

  return {
    reasons: {
      damaged: t('return-damaged', 'Damaged'),
      expired: t('return-expired', 'Expired'),
      wrong_item: t('return-wrong-item', 'Wrong item'),
      unwanted: t('return-unwanted', 'Not wanted'),
      other: t('other', 'Other'),
    } satisfies Record<ReturnReason, string>,
    methods: {
      cash: t('cash', 'Cash'),
      card: t('card', 'Card'),
      mobile: t('mobile', 'Transfer or QPay'),
      credit: t('refund-credit', 'Off the store’s debt'),
    } satisfies Record<RefundMethod, string>,
  };
};
