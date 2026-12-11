import type { InferClientOutputs } from '@orpc/client';
import { useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { localTimeZone } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

export type Overview = InferClientOutputs<Client>['dashboard']['overview'];

export const useRetailSummary = () =>
  useQuery(orpc.dashboard.summary.queryOptions({ input: { timeZone: localTimeZone() ?? 'UTC' } }));

export const useOverview = (branchId: string | undefined) =>
  useQuery(
    orpc.dashboard.overview.queryOptions({
      input: { branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );
