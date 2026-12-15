import type { Icon } from '@tabler/icons-react';
import { Combobox, Command, Filter, Popover, useFilterContext } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useState } from 'react';

export type FilterOption = { value: string; label: string };

const OptionList = ({
  queryKey,
  label,
  options,
  onPicked,
}: {
  queryKey: string;
  label: string;
  options: FilterOption[];
  onPicked: () => void;
}) => {
  const [value, setValue] = useQueryState(queryKey);

  return (
    <Command>
      <Command.Input placeholder={`${label} хайх`} focusOnMount />
      <Command.List>
        <Command.Empty>Олдсонгүй</Command.Empty>
        {options.map((option) => (
          <Command.Item
            key={option.value}
            value={option.value}
            keywords={[option.label]}
            onSelect={() => {
              void setValue(option.value);
              onPicked();
            }}
          >
            <span className="truncate">{option.label}</span>
            <Combobox.Check checked={value === option.value} />
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
};

type SelectFilterProps = { queryKey: string; label: string; options: FilterOption[] };

export const SelectFilterView = ({ queryKey, label, options }: SelectFilterProps) => {
  const { resetFilterState } = useFilterContext();

  return (
    <Filter.View filterKey={queryKey}>
      <OptionList queryKey={queryKey} label={label} options={options} onPicked={resetFilterState} />
    </Filter.View>
  );
};

export const SelectFilterChip = ({
  queryKey,
  label,
  options,
  icon: FieldIcon,
}: SelectFilterProps & { icon: Icon }) => {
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
          {options.find((option) => option.value === value)?.label ?? value}
        </Popover.Trigger>
        <Combobox.Content>
          <OptionList
            queryKey={queryKey}
            label={label}
            options={options}
            onPicked={() => setOpen(false)}
          />
        </Combobox.Content>
      </Popover>
    </Filter.BarItem>
  );
};
