import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>;

export type CreditAccount = Outputs['credit']['get'];

export type CreditMove = Outputs['credit']['moves']['data'][number];

export type CreditReason = CreditMove['reason'];

export type RepaymentMethod = NonNullable<CreditMove['method']>;

export const CREDIT_ACCOUNT_TYPE = `${PLUGIN}:credit_account`;

export const ADJUST_TAB = 'adjust';

export const CURRENCY = 'MNT';

export const CREDIT_REASONS: CreditReason[] = ['charge', 'repayment', 'return', 'adjustment'];

export const REPAYMENT_METHODS: RepaymentMethod[] = ['cash', 'bank', 'card', 'other'];

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

export const useCreditAccounts = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.credit.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useCreditAccount = (companyId: string) =>
  useQuery(orpc.credit.get.queryOptions({ input: { companyId } }));

export const useCreditMoves = (companyId?: string) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.credit.moves.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor: offsetOf(cursor),
        ...(companyId ? { companyId } : { search, filter }),
      }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useCreditRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.credit.key(), orpc.dashboard.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};

export const useCreditLabels = () => {
  const { t } = useTranslation('retail');

  return {
    reasons: {
      charge: t('credit-charge', 'Sold on credit'),
      repayment: t('credit-repayment', 'Repayment'),
      return: t('credit-return', 'Goods returned'),
      adjustment: t('credit-adjustment', 'Adjustment'),
    } satisfies Record<CreditReason, string>,
    methods: {
      cash: t('cash', 'Cash'),
      bank: t('bank-transfer', 'Bank transfer'),
      card: t('card', 'Card'),
      other: t('other', 'Other'),
    } satisfies Record<RepaymentMethod, string>,
  };
};
