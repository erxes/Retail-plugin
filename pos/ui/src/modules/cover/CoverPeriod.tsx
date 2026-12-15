import { zodResolver } from '@hookform/resolvers/zod';
import { IconCalendar, IconClock, IconHistory, IconRefresh } from '@tabler/icons-react';
import { format } from 'date-fns';
import { Button, DatePicker, PanelField, PanelSection, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { formatDate } from '@/lib/dates';
import { TimeField } from '@/modules/fields/TimeField';

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const at = (day: Date, time: string) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const end = new Date(day);

  end.setHours(hours, minutes, 0, 0);

  return end;
};

const periodSchema = (beginAt: Date | null) =>
  z
    .object({
      endDate: z.date({ error: 'Хаалт дуусах огноог сонгоно уу' }),
      time: z
        .string({ error: 'Хаалт дуусах цагийг сонгоно уу' })
        .regex(TIME, 'Хаалт дуусах цагийг зөв оруулна уу'),
    })
    .superRefine(({ endDate, time }, context) => {
      if (!TIME.test(time)) return;

      const end = at(endDate, time);

      if (end > new Date())
        context.addIssue({
          code: 'custom',
          path: ['time'],
          message: 'Хаалт дуусах огноо, цаг одоогийн мөчөөс хэтрэхгүй байх ёстой',
        });
      else if (beginAt && end <= beginAt)
        context.addIssue({
          code: 'custom',
          path: ['time'],
          message: `Дуусах цаг эхлэх цагаас (${formatDate(beginAt)}) хойш байх ёстой`,
        });
    });

type Period = z.infer<ReturnType<typeof periodSchema>>;

const EndFields = ({ control, locked }: { control: Control<Period>; locked: boolean }) => (
  <>
    <PanelField icon={IconCalendar} label="Дуусах огноо" cell={false}>
      <Controller
        control={control}
        name="endDate"
        render={({ field }) => (
          <DatePicker
            aria-label="Дуусах огноо"
            variant="ghost"
            mode="single"
            value={field.value}
            maxDate={new Date()}
            clearable={false}
            disabled={locked ? true : undefined}
            onChange={(day) => {
              if (day instanceof Date) field.onChange(day);
            }}
          />
        )}
      />
    </PanelField>
    <PanelField icon={IconClock} label="Дуусах цаг" cell={false}>
      <Controller
        control={control}
        name="time"
        render={({ field }) => (
          <TimeField
            aria-label="Дуусах цаг"
            value={field.value}
            disabled={locked}
            onValueChange={field.onChange}
          />
        )}
      />
    </PanelField>
  </>
);

export const CoverPeriod = ({
  beginAt,
  endAt,
  locked,
  loading,
  onFetch,
}: {
  beginAt: Date | null;
  endAt: Date | null;
  locked: boolean;
  loading: boolean;
  onFetch: (endAt: Date) => void;
}) => {
  const [openedAt] = useState(() => new Date());
  const end = endAt ?? openedAt;

  const form = useForm<Period>({
    resolver: zodResolver(periodSchema(beginAt)),
    values: { endDate: end, time: format(end, 'HH:mm') },
  });

  const { errors } = form.formState;
  const error = errors.endDate?.message ?? errors.time?.message;

  return (
    <form
      onSubmit={(event) =>
        void form.handleSubmit(({ endDate, time }) => onFetch(at(endDate, time)))(event)
      }
    >
      <PanelSection title="Хугацаа" nested>
        <PanelField icon={IconHistory} label="Эхлэх">
          <span className="block px-2 tabular-nums">
            {beginAt ? formatDate(beginAt) : 'Дүн татахад тодорхойлогдоно'}
          </span>
        </PanelField>
        <EndFields control={form.control} locked={locked} />
        {error && (
          <p role="alert" className="px-1 text-xs font-medium text-destructive-text">
            {error}
          </p>
        )}
        {!locked && (
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="mt-1 w-full"
            disabled={loading}
          >
            {loading ? <Spinner size="sm" /> : <IconRefresh />}
            Хаалтын дүн татах
          </Button>
        )}
      </PanelSection>
    </form>
  );
};
