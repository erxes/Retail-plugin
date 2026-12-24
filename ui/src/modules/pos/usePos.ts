import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';

export type Pos = InferClientOutputs<Client>['pos']['list']['items'][number];

/** A device set up as one of a POS's tills. */
export type Device = InferClientOutputs<Client>['posDevices']['list']['items'][number];

/** What one new till is set up with. */
export type Setup = InferClientOutputs<Client>['tillCredentials']['addDevice'];

export type Cover = InferClientOutputs<Client>['posCovers']['list']['items'][number];

type PaymentType = Pos['paymentTypes'][number];

export type OrderType = Pos['allowTypes'][number];

export const ORDER_TYPES = ['take', 'save', 'delivery'] as const satisfies readonly OrderType[];

export const usePosList = () => useQuery(orpc.pos.list.queryOptions({ input: {} }));

/** A POS's tills, read again while they show: whether each is connected changes by itself. */
export const useDevices = (posId: string, every = 30_000) =>
  useQuery({
    ...orpc.posDevices.list.queryOptions({ input: { posId } }),
    refetchInterval: every,
  });

/** Reads the POSes and their tills again. */
export const usePosRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: orpc.pos.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.posDevices.key() });
  };
};

/** A POS's cashiers and admins, and since when each who has a till password has it, once known. */
export const useTillPasswords = (pos: Pos) => {
  const userIds = [...new Set([...pos.cashierIds, ...pos.adminIds])];
  const { data } = useQuery(orpc.pos.passwords.queryOptions({ input: { userIds } }));

  return {
    userIds,
    since: data && new Map(data.items.map((item) => [item.userId, item.updatedAt])),
  };
};

/** Why nobody can sign in at a POS's tills and what to do about it; null once somebody can. */
export const useNobodySignsIn = (pos: Pos) => {
  const { t } = useTranslation('retail');
  const { userIds, since } = useTillPasswords(pos);

  if (userIds.length === 0)
    return t(
      'nobody-picked',
      'Nobody can sign in at a till yet: pick them in «Who works the tills», save, then set their «Till passwords».',
    );

  return since?.size === 0
    ? t(
        'nobody-has-password',
        'Nobody can sign in at a till yet: none of the people picked has a password. Set them in «Till passwords».',
      )
    : null;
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
