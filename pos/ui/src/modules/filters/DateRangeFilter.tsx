import { type Icon, IconCalendar, IconChevronLeft } from '@tabler/icons-react';
import { Button, Combobox, Command, DatePicker, Filter, Popover, useFilterContext } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useState } from 'react';
import { DATE_PRESETS, dateRangeLabel, parseDateRange, rangeToken } from './dateRange';

type DateRangeFilterProps = { queryKey: string; label: string };

const RangeCalendar = ({
  queryKey,
  label,
  onPicked,
  onBack,
}: DateRangeFilterProps & { onPicked: () => void; onBack?: () => void }) => {
  const [value, setValue] = useQueryState(queryKey);

  const [range, setRange] = useState<{ from: Date; to?: Date } | undefined>(() =>
    parseDateRange(value),
  );

  return (
    <>
      {onBack && (
        <Button
          variant="ghost"
          className="w-full justify-start rounded-none"
          aria-label={`${label}: бэлэн хугацаа руу буцах`}
          onClick={onBack}
        >
          <IconChevronLeft />
          Бэлэн хугацаанууд
        </Button>
      )}
      <div className={onBack ? 'border-t' : undefined}>
        <DatePicker
          inline
          mode="range"
          aria-label={label}
          value={range}
          clearable={false}
          onChange={(picked) => {
            if (!picked || picked instanceof Date || Array.isArray(picked) || !picked.from) return;

            setRange({ from: picked.from, to: picked.to });

            if (!picked.to) return;

            void setValue(rangeToken({ from: picked.from, to: picked.to }));
            onPicked();
          }}
        />
      </div>
    </>
  );
};

const RangePicker = ({
  queryKey,
  label,
  onPicked,
  withBack,
}: DateRangeFilterProps & { onPicked: () => void; withBack?: boolean }) => {
  const [value, setValue] = useQueryState(queryKey);
  const [custom, setCustom] = useState(false);

  if (custom)
    return (
      <RangeCalendar
        queryKey={queryKey}
        label={label}
        onPicked={onPicked}
        onBack={withBack ? () => setCustom(false) : undefined}
      />
    );

  return (
    <Command>
      <Command.Input placeholder={label} focusOnMount />
      <Command.List>
        {Object.entries(DATE_PRESETS).map(([token, preset]) => (
          <Command.Item
            key={token}
            value={token}
            keywords={[preset.label]}
            onSelect={() => {
              void setValue(token);
              onPicked();
            }}
          >
            {preset.label}
            <Combobox.Check checked={value === token} />
          </Command.Item>
        ))}
        <Command.Separator />
        <Command.Item value="custom" keywords={['Өдөр сонгох']} onSelect={() => setCustom(true)}>
          <IconCalendar />
          Өдөр сонгох…
          <Combobox.Check checked={Boolean(value && !Object.hasOwn(DATE_PRESETS, value))} />
        </Command.Item>
      </Command.List>
    </Command>
  );
};

export const DateRangeFilterView = ({ queryKey, label }: DateRangeFilterProps) => {
  const { resetFilterState } = useFilterContext();

  return (
    <Filter.View filterKey={queryKey}>
      <RangePicker queryKey={queryKey} label={label} onPicked={resetFilterState} />
    </Filter.View>
  );
};

export const DateRangeFilterChip = ({
  queryKey,
  label,
  icon: FieldIcon,
}: DateRangeFilterProps & { icon: Icon }) => {
  const [value] = useQueryState(queryKey);
  const [open, setOpen] = useState(false);

  return (
    <Filter.BarItem queryKey={queryKey}>
      <Filter.BarName>
        <FieldIcon />
        {label}
      </Filter.BarName>
      <Popover open={open} onOpenChange={setOpen}>
        <Popover.Trigger render={<Filter.BarButton />}>
          <span className="tabular-nums">{dateRangeLabel(value)}</span>
        </Popover.Trigger>
        <Combobox.Content>
          <RangePicker queryKey={queryKey} label={label} onPicked={() => setOpen(false)} withBack />
        </Combobox.Content>
      </Popover>
    </Filter.BarItem>
  );
};
