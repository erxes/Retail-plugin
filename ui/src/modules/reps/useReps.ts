import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orpc, PLUGIN } from '~/orpc.ts';

export type Rep = InferClientOutputs<Client>['reps']['list']['items'][number];

/** A rep opens by their member id: one rep row per member. */
export const REP_TYPE = `${PLUGIN}:rep`;

const allReps = () => orpc.reps.list.queryOptions({ input: {} });

export const useReps = () => useQuery(allReps());

export const useRep = (userId: string) =>
  useQuery({
    ...allReps(),
    select: (data) => data.items.find((rep) => rep.userId === userId) ?? null,
  });

export const useRepsRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.reps.key(), orpc.catalog.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};
