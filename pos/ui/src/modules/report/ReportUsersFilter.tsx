import { IconUsers } from '@tabler/icons-react';
import { Combobox, Command, Filter, Popover, useFilterContext } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import { useConfig } from '@/hooks/useConfig';
import { ALL_USERS, LABELS, reportQuery, usersOf } from './reportFilter';

const ALL_LABEL = 'Бүх ажилчид';

const useUserOptions = () => {
  const { config } = useConfig();

  return config.users.map((user) => ({
    value: user.id,
    label: user.fullName || user.email || user.id,
  }));
};

const useReportUsers = () => {
  const { user } = useConfig();
  const [{ users }, setQuery] = useQueryStates({ users: reportQuery.users });
  const selected = usersOf(users, user.id);
  const pick = (next: string[]) => void setQuery({ users: next.length ? next : [ALL_USERS] });

  const toggle = (id: string) =>
    pick(selected.includes(id) ? selected.filter((one) => one !== id) : [...selected, id]);

  return { selected, toggle, selectAll: () => pick([]) };
};

const UserOptionList = ({ onPicked }: { onPicked?: () => void }) => {
  const options = useUserOptions();
  const { selected, toggle, selectAll } = useReportUsers();

  return (
    <Command>
      <Command.Input placeholder={`${LABELS.users} хайх`} focusOnMount />
      <Command.List>
        <Command.Empty>Олдсонгүй</Command.Empty>
        <Command.Item
          value={ALL_LABEL}
          onSelect={() => {
            selectAll();
            onPicked?.();
          }}
        >
          <IconUsers />
          <span className="truncate">{ALL_LABEL}</span>
          <Combobox.Check checked={selected.length === 0} />
        </Command.Item>
        {options.map((option) => (
          <Command.Item
            key={option.value}
            value={`${option.label} ${option.value}`}
            onSelect={() => {
              toggle(option.value);
              onPicked?.();
            }}
          >
            <span className="truncate">{option.label}</span>
            <Combobox.Check checked={selected.includes(option.value)} />
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
};

export const ReportUsersFilterView = () => {
  const { resetFilterState } = useFilterContext();

  return (
    <Filter.View filterKey="users">
      <UserOptionList onPicked={resetFilterState} />
    </Filter.View>
  );
};

export const ReportUsersFilterBar = () => {
  const options = useUserOptions();
  const { selected } = useReportUsers();
  const first = options.find((option) => option.value === selected[0])?.label ?? selected[0];
  let label = ALL_LABEL;

  if (selected.length > 1) label = `${selected.length} ажилтан`;
  else if (first) label = first;

  return (
    <Filter.BarItem queryKey="users">
      <Filter.BarName>
        <IconUsers />
        {LABELS.users}
      </Filter.BarName>
      <Popover>
        <Popover.Trigger render={<Filter.BarButton />}>
          <span className="truncate">{label}</span>
        </Popover.Trigger>
        <Combobox.Content>
          <UserOptionList />
        </Combobox.Content>
      </Popover>
    </Filter.BarItem>
  );
};
