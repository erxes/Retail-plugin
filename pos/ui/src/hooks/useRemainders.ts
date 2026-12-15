import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/lib/orpc';
import { useConfig } from './useConfig';

/** How often the till reads the stock again: the hub fetches it from retail every minute. */
const READ_EVERY = 15_000;

/** The stock the hub keeps, by product id, when the POS shows or checks it. */
export const useRemainders = () => {
  const { config } = useConfig();
  const shown = config.pos.showRemainder;

  const { data } = useQuery({
    ...orpc.remainders.list.queryOptions(),
    // The till caps the cart at it when it checks the stock, shown or not.
    enabled: shown || config.pos.checkRemainder,
    refetchInterval: READ_EVERY,
  });

  return { shown, byProduct: new Map((data ?? []).map((row) => [row.productId, row])) };
};
