import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/lib/orpc';
import { useConfig } from './useConfig';

/** The stock the hub keeps, by product id, when the POS shows it. */
export const useRemainders = () => {
  const { config } = useConfig();
  const shown = config.pos.showRemainder;

  const { data } = useQuery({ ...orpc.remainders.list.queryOptions(), enabled: shown });

  return { shown, byProduct: new Map((data ?? []).map((row) => [row.productId, row])) };
};
