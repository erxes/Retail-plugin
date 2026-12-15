import { addDays, endOfDay, startOfDay, subDays } from 'date-fns';
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from '@/lib/constants';
import type { OrderListInput, OrderStatus, OrderType } from '@/lib/types';
import { parseDateRange } from '@/modules/filters/dateRange';

export const SORTS = {
  createdAt_desc: { label: 'Сүүлд нэмэгдсэн', sortField: 'createdAt', sortDirection: 'desc' },
  createdAt_asc: { label: 'Эхэлж нэмэгдсэн', sortField: 'createdAt', sortDirection: 'asc' },
  updatedAt_desc: { label: 'Сүүлд өөрчилсөн', sortField: 'updatedAt', sortDirection: 'desc' },
  updatedAt_asc: { label: 'Эхэлж өөрчилсөн', sortField: 'updatedAt', sortDirection: 'asc' },
} as const satisfies Record<
  string,
  { label: string } & Required<Pick<OrderListInput, 'sortField' | 'sortDirection'>>
>;

const keysOf = <K extends string>(record: Record<K, unknown>) =>
  Object.keys(record).filter((key): key is K => Object.hasOwn(record, key));

export const ALL_STATUSES: OrderStatus[] = keysOf(ORDER_STATUS_LABELS);

const ALL_TYPES: OrderType[] = keysOf(ORDER_TYPE_LABELS);

const ordersFilterParams = {
  searchValue: parseAsString,
  statuses: parseAsStringLiteral(ALL_STATUSES),
  types: parseAsStringLiteral(ALL_TYPES),
  sort: parseAsStringLiteral(keysOf(SORTS)),
  isPaid: parseAsStringLiteral(['paid', 'notPaid']),
  created: parseAsString,
  due: parseAsString,
};

export const useOrdersFilterInput = (statuses?: OrderStatus[]): OrderListInput => {
  const [query] = useQueryStates(ordersFilterParams);
  const created = parseDateRange(query.created);
  const due = parseDateRange(query.due);
  const status = query.statuses;
  const picked = status && (!statuses || statuses.includes(status)) ? [status] : undefined;
  const { sortField, sortDirection } = SORTS[query.sort ?? 'updatedAt_desc'];
  const today = new Date();

  return {
    search: query.searchValue ?? undefined,
    statuses: picked ?? statuses,
    types: query.types ? [query.types] : undefined,
    paid: query.isPaid ? query.isPaid === 'paid' : undefined,
    from: created?.from ?? startOfDay(subDays(today, 10)),
    to: created?.to ?? endOfDay(addDays(today, 1)),
    dueFrom: due?.from,
    dueTo: due?.to,
    sortField,
    sortDirection,
  };
};
