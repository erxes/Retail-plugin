import type { Icon } from '@tabler/icons-react';
import { Combobox, Command, Filter, useFilterContext, usePageHotkey } from 'erxes-ui';
import { parseAsBoolean, parseAsString, useQueryState, useQueryStates } from 'nuqs';
import type { ReactNode } from 'react';
import { DateRangeFilterChip, DateRangeFilterView } from './DateRangeFilter';
import { type FilterOption, SelectFilterChip, SelectFilterView } from './SelectFilter';

export type FilterField = { key: string; label: string; icon: Icon } & (
  | { kind: 'select'; options: FilterOption[] }
  | { kind: 'date' }
  | { kind: 'toggle' }
);

type Search = { label?: string };

export const useFilterHotkey = () => {
  const { setOpen, setView } = useFilterContext();

  usePageHotkey('f', () => {
    setView('root');
    setOpen(true);
  });
};

const useFilterValues = (fields: FilterField[], search: Search | undefined) => {
  const [values] = useQueryStates({
    ...(search ? { searchValue: parseAsString } : {}),
    ...Object.fromEntries(
      fields.map((field) => [field.key, field.kind === 'toggle' ? parseAsBoolean : parseAsString]),
    ),
  });

  return values;
};

const ToggleItem = ({ field }: { field: FilterField }) => {
  const [value, setValue] = useQueryState(field.key, parseAsBoolean);
  const { icon: FieldIcon } = field;

  return (
    <Filter.CommandItem
      value={field.key}
      keywords={[field.label]}
      checked={Boolean(value)}
      onSelect={() => void setValue(value ? null : true)}
    >
      <FieldIcon />
      {field.label}
      <Combobox.Check checked={Boolean(value)} />
    </Filter.CommandItem>
  );
};

const RootView = ({
  fields,
  values,
  search,
}: {
  fields: FilterField[];
  values: Record<string, string | boolean | null>;
  search: Search | undefined;
}) => {
  const dates = fields.filter((field) => field.kind === 'date');

  const item = (field: FilterField) => {
    const { icon: FieldIcon } = field;

    if (field.kind === 'toggle') return <ToggleItem key={field.key} field={field} />;

    return (
      <Filter.Item
        key={field.key}
        value={field.key}
        keywords={[field.label]}
        active={Boolean(values[field.key])}
      >
        <FieldIcon />
        {field.label}
      </Filter.Item>
    );
  };

  return (
    <Filter.View>
      <Command>
        <Filter.CommandInput placeholder="Шүүлтүүр" focusOnMount />
        <Command.List>
          {search && <Filter.SearchValueTrigger />}
          {fields.filter((field) => field.kind !== 'date').map(item)}
          {dates.length > 0 && <Command.Separator />}
          {dates.map(item)}
        </Command.List>
      </Command>
    </Filter.View>
  );
};

export const TillFilterMenu = ({
  id,
  fields,
  search,
}: {
  id: string;
  fields: FilterField[];
  search?: Search;
}) => {
  const values = useFilterValues(fields, search);

  useFilterHotkey();

  return (
    <>
      <Filter.Popover scope={id}>
        <Filter.Trigger isFiltered={Object.values(values).some(Boolean)} />
        <Combobox.Content>
          <RootView fields={fields} values={values} search={search} />
          {fields.map((field) => {
            if (field.kind === 'select')
              return (
                <SelectFilterView
                  key={field.key}
                  queryKey={field.key}
                  label={field.label}
                  options={field.options}
                />
              );

            if (field.kind === 'date')
              return (
                <DateRangeFilterView key={field.key} queryKey={field.key} label={field.label} />
              );

            return null;
          })}
        </Combobox.Content>
      </Filter.Popover>
      <Filter.Dialog>
        {search && (
          <Filter.View filterKey="searchValue" inDialog>
            <Filter.DialogStringView filterKey="searchValue" label={search.label} />
          </Filter.View>
        )}
      </Filter.Dialog>
    </>
  );
};

export const TillFilterChips = ({ fields, search }: { fields: FilterField[]; search?: Search }) => (
  <>
    {search && <Filter.SearchValueBarItem />}
    {fields.map((field) => {
      if (field.kind === 'select')
        return (
          <SelectFilterChip
            key={field.key}
            queryKey={field.key}
            label={field.label}
            icon={field.icon}
            options={field.options}
          />
        );

      if (field.kind === 'date')
        return (
          <DateRangeFilterChip
            key={field.key}
            queryKey={field.key}
            label={field.label}
            icon={field.icon}
          />
        );

      const { icon: FieldIcon } = field;

      return (
        <Filter.BarItem key={field.key} queryKey={field.key}>
          <Filter.BarName>
            <FieldIcon />
            {field.label}
          </Filter.BarName>
        </Filter.BarItem>
      );
    })}
  </>
);

export const TillFilter = ({
  id,
  fields,
  searchLabel,
  children,
}: {
  id: string;
  fields: FilterField[];
  searchLabel?: string;
  children?: ReactNode;
}) => (
  <Filter id={id}>
    <Filter.Bar>
      <TillFilterMenu id={id} fields={fields} search={{ label: searchLabel }} />
      <TillFilterChips fields={fields} search={{ label: searchLabel }} />
      {children}
    </Filter.Bar>
  </Filter>
);
