import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useListFilterParams } from 'erxes-ui';
import { z } from 'zod';
import { nextCursor } from '~/components/coreCursor.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

export type Product = InferClientOutputs<Client>['products']['get'];

export type ProductCategory = InferClientOutputs<Client>['productCategories']['create'];

export const PRODUCT_TYPE = `${PLUGIN}:product`;

export const PRODUCT_CATEGORY_TYPE = `${PLUGIN}:product_category`;

const FilterRules = z.object({
  rules: z.array(z.object({ path: z.string(), value: z.unknown() })).default([]),
});

const Status = z.enum(['active', 'archived']);

/** The category and status a list's filter bar asks for: core's product list takes these. */
const askedOf = (filter: string | undefined) => {
  const parsed = FilterRules.safeParse(filter ? parsedJson(filter) : {});
  const rules = parsed.success ? parsed.data.rules : [];

  const valueOf = (path: string) => {
    const value = rules.find((rule) => rule.path === path)?.value;
    const first: unknown = Array.isArray(value) ? value[0] : value;

    return typeof first === 'string' ? first : undefined;
  };

  const status = Status.safeParse(valueOf('subject.status'));

  return {
    categoryId: valueOf('subject.categoryId'),
    status: status.success ? status.data : undefined,
  };
};

const parsedJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

const RuleGroup = z.looseObject({
  rules: z.array(z.looseObject({ path: z.string().optional() })).default([]),
});

/**
 * A list's filter split for a list of core's products that retail keeps something of (a gate):
 * the category goes to core's catalog, every other rule to retail's own filter.
 */
export const catalogFilterOf = (filter: string | undefined) => {
  const parsed = RuleGroup.safeParse(filter ? parsedJson(filter) : undefined);

  if (!parsed.success) return { categoryId: undefined, filter };

  const rest = parsed.data.rules.filter((rule) => rule.path !== 'subject.categoryId');

  return {
    categoryId: askedOf(filter).categoryId,
    filter: rest.length ? JSON.stringify({ ...parsed.data, rules: rest }) : undefined,
  };
};

export const useProducts = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.products.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor, search, ...askedOf(filter) }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

export const useProduct = (id: string) =>
  useQuery(orpc.products.get.queryOptions({ input: { id } }));

/** Where a product is picked in each warehouse the member works at. */
export const useProductWhere = (productId: string) =>
  useQuery(orpc.productPlaces.where.queryOptions({ input: { productId } }));

export const useCategories = () =>
  useQuery(orpc.productCategories.list.queryOptions({ input: {}, staleTime: 60_000 }));
