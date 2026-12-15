import { IconCalendar, IconCircleDot } from '@tabler/icons-react';
import { Filter } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import type { ReactNode } from 'react';
import { type FilterField, TillFilterChips, TillFilterMenu } from '@/modules/filters/TillFilter';
import { COVER_STATUS_OPTIONS } from './CoverStatus';
import { coverFilters } from './useCoverList';

export const COVERS_FILTER_ID = 'covers';

const FIELDS: FilterField[] = [
  {
    key: 'status',
    label: 'Төлөв',
    icon: IconCircleDot,
    kind: 'select',
    options: COVER_STATUS_OPTIONS,
  },
  { key: 'created', label: 'Огнооны хүрээ', icon: IconCalendar, kind: 'date' },
];

export const CoversFilterButton = ({ count }: { count: ReactNode }) => (
  <div className="flex items-center gap-2">
    <div className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{count}</div>
    <TillFilterMenu id={COVERS_FILTER_ID} fields={FIELDS} />
  </div>
);

export const CoversFilterChips = () => {
  const [{ created, status }] = useQueryStates(coverFilters);

  if (created === null && status === null) return null;

  return (
    <div className="flex min-h-10 shrink-0 items-center border-b bg-background px-3 py-1.5">
      <Filter.Bar>
        <TillFilterChips fields={FIELDS} />
      </Filter.Bar>
    </div>
  );
};
