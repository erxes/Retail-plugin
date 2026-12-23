import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { orpc } from '@/lib/orpc';
import { activeOrderIdAtom } from '@/store/cart.store';
import { useConfig } from './useConfig';

/** How often the till reads the stock again: the hub fetches it from retail every minute. */
const READ_EVERY = 15_000;

/**
 * The free stock, when the POS shows or checks it: what the hub keeps less what the other open
 * orders hold; the order open here holds nothing against itself. `leftOf` is undefined until the
 * hub has fetched the store's stock once.
 */
export const useRemainders = () => {
  const { config } = useConfig();
  const orderId = useAtomValue(activeOrderIdAtom) ?? undefined;
  const shown = config.pos.showRemainder;

  const { data } = useQuery({
    ...orpc.remainders.list.queryOptions({ input: { orderId } }),
    // The till caps the cart at it when it checks the stock, shown or not.
    enabled: shown || config.pos.checkRemainder,
    refetchInterval: READ_EVERY,
  });

  const byProduct = new Map((data?.items ?? []).map((row) => [row.productId, row.remainder]));

  const leftOf = (productId: string) =>
    data?.fetchedAt ? (byProduct.get(productId) ?? 0) : undefined;

  return { shown, leftOf };
};
