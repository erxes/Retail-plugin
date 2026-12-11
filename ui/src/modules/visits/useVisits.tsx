import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { Badge, type BadgeProps, useListFilterParams } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { withStatus } from '~/components/StatusBoard.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';

export type StoreVisit = InferClientOutputs<Client>['visits']['get'];

export type VisitStatus = StoreVisit['status'];

export const STORE_VISIT_TYPE = `${PLUGIN}:store_visit`;

export const VISIT_STATUSES: VisitStatus[] = ['planned', 'in_progress', 'done', 'missed'];

export const VISIT_STATUS_INFO: Record<
  VisitStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  planned: { key: 'visit-planned', label: 'Planned', variant: 'secondary' },
  in_progress: { key: 'visit-in-progress', label: 'In progress', variant: 'info' },
  done: { key: 'visit-done', label: 'Done', variant: 'success' },
  missed: { key: 'visit-missed', label: 'Missed', variant: 'warning' },
};

export const VisitStatusBadge = ({ status }: { status: VisitStatus }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = VISIT_STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

export const useVisits = (status?: VisitStatus) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.visits.list.infiniteOptions({
      input: (cursor: number | undefined) => ({
        cursor,
        search,
        filter: withStatus(filter, status),
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

export const useVisit = (id: string) => useQuery(orpc.visits.get.queryOptions({ input: { id } }));
