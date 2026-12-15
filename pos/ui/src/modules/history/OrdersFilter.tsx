import {
  IconArrowsSort,
  IconCalendar,
  IconCalendarTime,
  IconCreditCard,
  IconListCheck,
  IconTag,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from '@/lib/constants';
import type { OrderStatus } from '@/lib/types';
import { type FilterField, TillFilter } from '@/modules/filters/TillFilter';
import { ALL_STATUSES, SORTS } from './ordersFilterQuery';

const SORT_OPTIONS = Object.entries(SORTS).map(([value, sort]) => ({ value, label: sort.label }));

const useOrderFields = (statuses: OrderStatus[]): FilterField[] => {
  const { config } = useConfig();

  return [
    {
      key: 'statuses',
      label: 'Төлөв',
      icon: IconListCheck,
      kind: 'select',
      options: statuses.map((status) => ({ value: status, label: ORDER_STATUS_LABELS[status] })),
    },
    {
      key: 'types',
      label: 'Төрөл',
      icon: IconTag,
      kind: 'select',
      options: config.pos.allowTypes.map((type) => ({
        value: type,
        label: ORDER_TYPE_LABELS[type],
      })),
    },
    {
      key: 'sort',
      label: 'Эрэмбэлэх',
      icon: IconArrowsSort,
      kind: 'select',
      options: SORT_OPTIONS,
    },
    {
      key: 'isPaid',
      label: 'Төлбөр',
      icon: IconCreditCard,
      kind: 'select',
      options: [
        { value: 'paid', label: 'Төлөгдсөн' },
        { value: 'notPaid', label: 'Төлөгдөөгүй' },
      ],
    },
    { key: 'created', label: 'Огнооны хүрээ', icon: IconCalendar, kind: 'date' },
    { key: 'due', label: 'Дуусах огноо', icon: IconCalendarTime, kind: 'date' },
  ];
};

export const OrdersFilter = ({
  id,
  statuses = ALL_STATUSES,
  children,
}: {
  id: string;
  statuses?: OrderStatus[];
  children?: ReactNode;
}) => (
  <TillFilter id={id} fields={useOrderFields(statuses)}>
    {children}
  </TillFilter>
);
