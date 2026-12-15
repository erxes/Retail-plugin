import { IconClock } from '@tabler/icons-react';
import { Button, Dialog, Filter, Label, useFilterContext } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { type SubmitEvent, useId, useState } from 'react';
import { DEFAULT_TIME, LABELS, splitTimeRange, TIME_RANGE } from './reportFilter';
import { TimeField } from '@/modules/fields/TimeField';

const TimeInput = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const id = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} variant="muted">
        {label}
      </Label>
      <TimeField id={id} value={value} onValueChange={onChange} />
    </div>
  );
};

const TimeDialog = () => {
  const { resetFilterState } = useFilterContext();
  const [query, setQuery] = useQueryState('time');
  const initial = splitTimeRange(query);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);

  const apply = (event: SubmitEvent) => {
    event.preventDefault();

    const value = `${start}-${end}`;

    void setQuery(value === DEFAULT_TIME || !TIME_RANGE.test(value) ? null : value);
    resetFilterState();
  };

  return (
    <Dialog.Content>
      <form onSubmit={apply}>
        <Dialog.Header>
          <Dialog.Title>{LABELS.time}аар шүүх</Dialog.Title>
        </Dialog.Header>
        <div className="my-4 grid grid-cols-2 gap-3">
          <TimeInput label="Эхлэх" value={start} onChange={setStart} />
          <TimeInput label="Дуусах" value={end} onChange={setEnd} />
        </div>
        <Dialog.Footer>
          <Dialog.Close render={<Button variant="outline" size="lg" />}>Болих</Dialog.Close>
          <Button size="lg" type="submit">
            Хэрэглэх
          </Button>
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  );
};

export const ReportTimeFilterDialogView = () => (
  <Filter.View filterKey="time" inDialog>
    <TimeDialog />
  </Filter.View>
);

export const ReportTimeFilterBar = () => {
  const [query] = useQueryState('time');
  const { start, end } = splitTimeRange(query);

  return (
    <Filter.BarItem queryKey="time">
      <Filter.BarName>
        <IconClock />
        {LABELS.time}
      </Filter.BarName>
      <Filter.BarButton filterKey="time" inDialog>
        <span className="tabular-nums">
          {start} – {end}
        </span>
      </Filter.BarButton>
    </Filter.BarItem>
  );
};
