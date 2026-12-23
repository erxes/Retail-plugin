import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { orpc } from '~/orpc.ts';
import { discountOf, type LineValues } from './orderLineValues.ts';
import type { Order } from './useOrders.ts';

/** What each line costs at the place now, as the order will be priced once it is saved. */
export const usePriced = (branchId: string, lines: LineValues[]) => {
  const asked = lines
    .filter((line) => line.productId && Number(line.quantity) > 0)
    .map((line) => ({ productId: line.productId, quantity: Number(line.quantity) }));

  const quote = useQuery({
    ...orpc.prices.quote.queryOptions({ input: { branchId, lines: asked } }),
    enabled: branchId !== '' && asked.length > 0,
    placeholderData: keepPreviousData,
  });

  const priceOf = new Map((quote.data?.data ?? []).map((line) => [line.productId, line.unitPrice]));

  const amounts = lines.map((line) => {
    const unitPrice = priceOf.get(line.productId);

    return unitPrice === undefined || unitPrice === null || !line.productId
      ? null
      : Math.round(unitPrice * Number(line.quantity)) - discountOf(line);
  });

  return { priceOf, amounts, total: amounts.reduce<number>((sum, one) => sum + (one ?? 0), 0) };
};

/** What is free at the place of the products picked, the order's own hold counted back. */
export const useFree = (branchId: string, ids: string[], order?: Order) => {
  const wanted = [...new Set(ids.filter(Boolean))].toSorted();

  const stock = useQuery({
    ...orpc.catalog.list.queryOptions({
      input: { branchId, productIds: wanted, limit: Math.max(1, wanted.length) },
    }),
    enabled: branchId !== '' && wanted.length > 0,
    placeholderData: keepPreviousData,
  });

  const own = Map.groupBy(order?.lines ?? [], (line) => line.productId);

  return new Map(
    (stock.data?.items ?? []).map((item) => [
      item.productId,
      item.free + (own.get(item.productId) ?? []).reduce((sum, line) => sum + line.quantity, 0),
    ]),
  );
};
