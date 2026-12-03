import type { InferClientOutputs } from '@orpc/client';
import { useQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { orpc } from '~/orpc.ts';

export type Overview = InferClientOutputs<Client>['dashboard']['overview'];

export const useRetailSummary = () => useQuery(orpc.dashboard.summary.queryOptions({ input: {} }));

export const useOverview = (branchId: string | undefined) =>
  useQuery(orpc.dashboard.overview.queryOptions({ input: { branchId } }));
