import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import {
  Badge,
  type BadgeProps,
  fromAmountInput,
  toAmountInput,
  useListFilterParams,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { withStatus } from '~/components/StatusBoard.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';

export type B2bStore = InferClientOutputs<Client>['b2bStores']['get'];

export type StoreStatus = B2bStore['status'];

export type Zone = InferClientOutputs<Client>['zones']['get'];

export const B2B_STORE_TYPE = `${PLUGIN}:b2b_store`;

export const ZONE_TYPE = `${PLUGIN}:zone`;

export const DECISION_TAB = 'decision';

export const STORE_STATUSES: StoreStatus[] = ['pending', 'active', 'rejected', 'blocked'];

export const STORE_STATUS_INFO: Record<
  StoreStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  pending: { key: 'store-pending', label: 'Waiting for approval', variant: 'warning' },
  active: { key: 'store-active', label: 'Active', variant: 'success' },
  rejected: { key: 'store-rejected', label: 'Rejected', variant: 'secondary' },
  blocked: { key: 'store-blocked', label: 'Blocked', variant: 'destructive' },
};

export const StoreStatusBadge = ({ status }: { status: StoreStatus }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = STORE_STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

export const CREDIT_DAYS = [0, 14, 30, 45];

/** ISO weekdays, 1 Monday … 7 Sunday, as zones keep their delivery days. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

export const useWeekdayNames = () => {
  const { t } = useTranslation('retail');

  const names: Record<number, string> = {
    1: t('weekday-1', 'Mon'),
    2: t('weekday-2', 'Tue'),
    3: t('weekday-3', 'Wed'),
    4: t('weekday-4', 'Thu'),
    5: t('weekday-5', 'Fri'),
    6: t('weekday-6', 'Sat'),
    7: t('weekday-7', 'Sun'),
  };

  return (days: number[]) =>
    days.length === 0
      ? t('every-day', 'Every day')
      : days.map((day) => names[day] ?? '').join(', ');
};

const CURRENCY = 'MNT';

/** A credit amount in minor units as the tugrik a form field shows, and back. */
export const majorOf = (minor: number) => Number(toAmountInput(minor, CURRENCY));

export const minorOf = (major: number | '') =>
  major === '' ? 0 : fromAmountInput(String(major), CURRENCY);

export const useTermsText = () => {
  const { t } = useTranslation('retail');

  return (days: number) =>
    days === 0 ? t('cash', 'Cash') : t('credit-days', { days, defaultValue: '{{days}} days' });
};

export const useStores = (status?: StoreStatus) => {
  const { filter, search } = useListFilterParams();

  const matched = useQuery({
    ...contactSearchQueries.companies({ search }),
    enabled: Boolean(search),
    select: ({ data }) => data.map((company) => company.id),
  });

  return useInfiniteQuery({
    ...orpc.b2bStores.list.infiniteOptions({
      input: (cursor: number | undefined) => ({
        cursor,
        search,
        searchCompanyIds: matched.data,
        filter: withStatus(filter, status),
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
    enabled: !search || !matched.isPending,
  });
};

export const useStoreCompanies = (companyIds: string[]) =>
  useQuery({
    ...contactSearchQueries.companies({ ids: companyIds }),
    enabled: companyIds.length > 0,
    select: ({ data }) => new Map(data.map((company) => [company.id, company])),
  });

export const useStore = (id: string) =>
  useQuery(orpc.b2bStores.get.queryOptions({ input: { id } }));

export const useZones = (filtered = false) => {
  const { filter, search } = useListFilterParams();

  return useQuery(orpc.zones.list.queryOptions({ input: filtered ? { filter, search } : {} }));
};

export const useZone = (id: string) => useQuery(orpc.zones.get.queryOptions({ input: { id } }));
