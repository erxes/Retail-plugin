import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orpc } from '~/orpc.ts';

export type Pos = InferClientOutputs<Client>['pos']['list']['items'][number];

export type Cover = InferClientOutputs<Client>['posCovers']['list']['items'][number];

type PaymentType = Pos['paymentTypes'][number];

export type OrderType = Pos['allowTypes'][number];

export const ORDER_TYPES = ['take', 'save', 'delivery'] as const satisfies readonly OrderType[];

export const usePosList = () => useQuery(orpc.pos.list.queryOptions({ input: {} }));

export const usePosRefresh = () => {
  const queryClient = useQueryClient();

  return () => void queryClient.invalidateQueries({ queryKey: orpc.pos.key() });
};

/** The eBarimt picker's value for core's default config: the POS names none. */
export const DEFAULT_EBARIMT = 'default';

/** A POS's settings as its form keeps them. */
export interface PosValues {
  name: string;
  allowTypes: OrderType[];
  cashierIds: string[];
  adminIds: string[];
  paymentTypes: PaymentType[];
  gatewayIds: string[];
  issueEbarimt: boolean;
  ebarimtId: string;
  showRemainder: boolean;
  checkRemainder: boolean;
  banFractions: boolean;
  cashierDiscountLimit: number;
  adminDiscountLimit: number;
  cashierSeesReport: boolean;
  orderPassword: string;
}
