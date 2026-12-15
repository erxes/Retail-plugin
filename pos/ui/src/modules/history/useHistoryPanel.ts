import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';

type HistoryPanel = { view: 'detail' | 'return'; id: string };

const panelParams = {
  orderId: parseAsString,
  orderView: parseAsStringLiteral(['return']),
};

export const useHistoryPanel = () => {
  const [query, setQuery] = useQueryStates(panelParams);

  const panel: HistoryPanel | null = query.orderId
    ? { id: query.orderId, view: query.orderView ?? 'detail' }
    : null;

  const setPanel = (next: HistoryPanel | null) =>
    void setQuery({
      orderId: next?.id ?? null,
      orderView: next?.view === 'return' ? 'return' : null,
    });

  return [panel, setPanel] as const;
};
