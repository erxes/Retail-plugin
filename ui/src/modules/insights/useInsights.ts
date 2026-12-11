import type { InferClientOutputs } from '@orpc/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import { localTimeZone, toast } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

export type Insight = InferClientOutputs<Client>['insights']['list'][number];

export const useInsights = (branchId: string | undefined) =>
  useQuery(
    orpc.insights.list.queryOptions({
      input: { branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );

export const useDismissInsight = () => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.insights.dismiss.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.insights.key() }),
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );
};

export type InsightCharts = InferClientOutputs<Client>['insights']['analytics'];

export const useInsightCharts = (branchId: string | undefined) =>
  useQuery(
    orpc.insights.analytics.queryOptions({
      input: { branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );
