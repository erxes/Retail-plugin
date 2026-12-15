import {
  IconCalendar,
  IconCalendarCog,
  IconClock,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import { Button, Combobox, Command, Filter, PageSubHeader, Spinner } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import { DateRangeFilterChip, DateRangeFilterView } from '@/modules/filters/DateRangeFilter';
import { SelectFilterChip, SelectFilterView } from '@/modules/filters/SelectFilter';
import { useFilterHotkey } from '@/modules/filters/TillFilter';
import { DATE_TYPE_OPTIONS, LABELS, reportQuery, useReportFiltered } from './reportFilter';
import { ReportTimeFilterBar, ReportTimeFilterDialogView } from './ReportTimeFilter';
import { ReportUsersFilterBar, ReportUsersFilterView } from './ReportUsersFilter';

const ReportFilterList = () => {
  const [query] = useQueryStates(reportQuery);

  return (
    <Command>
      <Filter.CommandInput placeholder="Шүүлтүүр" focusOnMount />
      <Command.List>
        <Filter.Item value="users" active={query.users !== null}>
          <IconUsers />
          {LABELS.users}
        </Filter.Item>
        <Filter.Item value="dateType" active={query.dateType !== null}>
          <IconCalendarCog />
          {LABELS.dateType}
        </Filter.Item>
        <Command.Separator />
        <Filter.Item value="date" active={query.date !== null}>
          <IconCalendar />
          {LABELS.date}
        </Filter.Item>
        <Filter.Item value="time" active={query.time !== null} inDialog>
          <IconClock />
          {LABELS.time}
        </Filter.Item>
      </Command.List>
    </Command>
  );
};

const ReportFilterPopover = () => {
  useFilterHotkey();

  return (
    <>
      <Filter.Popover scope="daily-report">
        <Filter.Trigger isFiltered={useReportFiltered()} />
        <Combobox.Content>
          <Filter.View>
            <ReportFilterList />
          </Filter.View>
          <ReportUsersFilterView />
          <SelectFilterView
            queryKey="dateType"
            label={LABELS.dateType}
            options={DATE_TYPE_OPTIONS}
          />
          <DateRangeFilterView queryKey="date" label={LABELS.date} />
        </Combobox.Content>
      </Filter.Popover>
      <Filter.Dialog>
        <ReportTimeFilterDialogView />
      </Filter.Dialog>
    </>
  );
};

export const ReportFilters = ({
  loading,
  onRefresh,
}: {
  loading: boolean;
  onRefresh: () => void;
}) => (
  <PageSubHeader>
    <Filter id="daily-report">
      <Filter.Bar>
        <ReportFilterPopover />
        <ReportUsersFilterBar />
        <SelectFilterChip
          queryKey="dateType"
          icon={IconCalendarCog}
          label={LABELS.dateType}
          options={DATE_TYPE_OPTIONS}
        />
        <DateRangeFilterChip queryKey="date" label={LABELS.date} icon={IconCalendar} />
        <ReportTimeFilterBar />
      </Filter.Bar>
    </Filter>
    <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
      {loading ? <Spinner size="sm" /> : <IconRefresh />}
      Шинэчлэх
    </Button>
  </PageSubHeader>
);
