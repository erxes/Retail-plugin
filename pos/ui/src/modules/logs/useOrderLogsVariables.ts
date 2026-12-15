import { endOfDay, startOfDay } from 'date-fns';
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { parseDateRange } from '@/modules/filters/dateRange';

const orderLogsParams = {
  searchValue: parseAsString,
  source: parseAsStringLiteral(['order', 'cart', 'cover']),
  user: parseAsString,
  created: parseAsString,
};

export const useOrderLogsVariables = () => {
  const [query] = useQueryStates(orderLogsParams);
  const range = parseDateRange(query.created);
  const today = new Date();

  return {
    orderNumber: query.searchValue?.trim().slice(0, 50) || undefined,
    source: query.source ?? undefined,
    userId: query.user || undefined,
    from: range?.from ?? startOfDay(today),
    to: range?.to ?? endOfDay(today),
  };
};
