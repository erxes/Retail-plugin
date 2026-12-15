import { IconCalendar, IconStack2, IconUser } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { type FilterField, TillFilter } from '@/modules/filters/TillFilter';
import { ORDER_LOG_SOURCES } from './orderLogUtils';
import { useUserLabel } from './useUserLabel';

const SOURCE_OPTIONS = Object.entries(ORDER_LOG_SOURCES).map(([value, { label }]) => ({
  value,
  label,
}));

export const OrderLogsFilter = ({ children }: { children?: ReactNode }) => {
  const { config } = useConfig();
  const userLabel = useUserLabel();

  const fields: FilterField[] = [
    {
      key: 'source',
      label: 'Эх үүсвэр',
      icon: IconStack2,
      kind: 'select',
      options: SOURCE_OPTIONS,
    },
    {
      key: 'user',
      label: 'Хэрэглэгч',
      icon: IconUser,
      kind: 'select',
      options: config.users.map((user) => ({ value: user.id, label: userLabel(user.id) })),
    },
    { key: 'created', label: 'Огноо', icon: IconCalendar, kind: 'date' },
  ];

  return (
    <TillFilter id="order-logs" fields={fields} searchLabel="Захиалгын дугаар">
      {children}
    </TillFilter>
  );
};
