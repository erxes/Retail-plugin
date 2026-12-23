import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery } from '@tanstack/react-query';
import { orpc } from '~/orpc.ts';

export type Board = InferClientOutputs<Client>['fulfilment']['board'];

export type BoardTrip = Board['trips'][number];

export type BoardAlert = Board['alerts'][number];

/** A warehouse's day, read again every half minute while the page is open. */
export const useToday = (branchId: string | undefined) =>
  useQuery({
    ...orpc.fulfilment.board.queryOptions({ input: { branchId: branchId ?? '' } }),
    enabled: branchId !== undefined,
    refetchInterval: 30_000,
  });
