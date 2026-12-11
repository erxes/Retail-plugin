import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

export type Customer = InferClientOutputs<Client>['customers']['get'];

export type Company = InferClientOutputs<Client>['companies']['get'];

export type ContactStatus = Customer['status'];

export const CUSTOMER_TYPE = `${PLUGIN}:customer`;

export const COMPANY_TYPE = `${PLUGIN}:company`;

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

export const useCustomers = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.customers.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useCompanies = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.companies.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useCustomer = (id: string) =>
  useQuery(orpc.customers.get.queryOptions({ input: { id } }));

export const useCompany = (id: string) =>
  useQuery(orpc.companies.get.queryOptions({ input: { id } }));
