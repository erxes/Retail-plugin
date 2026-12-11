import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

export type Product = InferClientOutputs<Client>['products']['get'];

export type ProductCategory = InferClientOutputs<Client>['productCategories']['create'];

export const PRODUCT_TYPE = `${PLUGIN}:product`;

export const PRODUCT_CATEGORY_TYPE = `${PLUGIN}:product_category`;

export const useProducts = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.products.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor: cursor === undefined ? undefined : Number(cursor),
        search,
        filter,
      }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useProduct = (id: string) =>
  useQuery(orpc.products.get.queryOptions({ input: { id } }));

export const useCategories = () =>
  useQuery(orpc.productCategories.list.queryOptions({ input: {}, staleTime: 60_000 }));
