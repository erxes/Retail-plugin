import { IconCalendar, IconClock, IconEraser } from '@tabler/icons-react';
import { format } from 'date-fns';
import { Button, DatePicker, PanelFormRow } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { cartChangedAtom } from '@/store/cart.store';
import { dueAtAtom } from '@/store/order.store';
import { TimeField } from '@/modules/fields/TimeField';

const useDueAt = () => {
  const [dueAt, setDueAt] = useAtom(dueAtAtom);
  const setChanged = useSetAtom(cartChangedAtom);

  const change = (next: string) => {
    setDueAt(next);
    setChanged(true);
  };

  return {
    dueAt,
    time: dueAt.slice(11, 16),
    setDay: (day: Date) => change(`${format(day, 'yyyy-MM-dd')}T${dueAt.slice(11, 16) || '00:00'}`),
    setTime: (time: string) =>
      change(`${dueAt.slice(0, 10) || format(new Date(), 'yyyy-MM-dd')}T${time}`),
    clear: () => change(''),
  };
};

const DueDay = ({ disabled }: { disabled: boolean }) => {
  const { dueAt, setDay } = useDueAt();
  const date = dueAt ? new Date(dueAt) : undefined;

  if (disabled) {
    return <span className="px-2 tabular-nums">{date ? format(date, 'yyyy.MM.dd') : '—'}</span>;
  }

  return (
    <DatePicker
      mode="single"
      variant="ghost"
      aria-label="Хүргэх өдөр"
      placeholder="Огноо сонгох"
      value={date}
      minDate={new Date()}
      onChange={(next) => next instanceof Date && setDay(next)}
    />
  );
};

export const Delivery = () => {
  const { paid } = useActiveOrder();
  const { dueAt, time, setTime, clear } = useDueAt();
  const disabled = paid > 0;

  return (
    <>
      <PanelFormRow label="Хүргэх өдөр" icon={IconCalendar}>
        <DueDay disabled={disabled} />
      </PanelFormRow>
      <PanelFormRow label="Хүргэх цаг" icon={IconClock}>
        <div className="flex items-center gap-1">
          <TimeField
            aria-label="Хүргэх цаг"
            className="min-w-0 flex-1"
            disabled={disabled}
            value={time}
            onValueChange={(next) => next && setTime(next)}
          />
          {Boolean(dueAt) && (
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label="Хүргэх хугацааг арилгах"
              className="flex-none"
              onClick={clear}
              disabled={disabled}
            >
              <IconEraser />
            </Button>
          )}
        </div>
      </PanelFormRow>
    </>
  );
};
