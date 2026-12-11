import { type ChartConfig, ChartContainer, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type * as Recharts from 'recharts';
import type { Overview } from './useRetailSummary.ts';

type Day = Overview['days'][number];

const MovesTip = ({ days, active, label }: { days: Day[]; active?: boolean; label?: unknown }) => {
  const { t } = useTranslation('retail');
  const { date, number } = useFormat();
  const day = days.find((row) => row.day === label);

  if (!active || !day) return null;

  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{date(day.day, 'PP')}</span>
      <span className="tabular-nums">
        {t('came-in', 'Came in')}: +{number(day.in)}
      </span>
      <span className="tabular-nums">
        {t('went-out', 'Went out')}: −{number(day.out)}
      </span>
    </div>
  );
};

export const movesBarsWith =
  (charts: typeof Recharts) =>
  ({ days }: { days: Day[] }) => {
    const { t } = useTranslation('retail');
    const { date, number } = useFormat();

    const config = {
      in: { label: t('came-in', 'Came in'), color: 'var(--chart-500)' },
      out: { label: t('went-out', 'Went out'), color: 'var(--chart-200)' },
    } satisfies ChartConfig;

    return (
      <ChartContainer config={config} className="aspect-auto h-48 w-full">
        <charts.BarChart responsive data={days} margin={{ left: 0, right: 0, top: 4 }}>
          <charts.CartesianGrid vertical={false} />
          <charts.XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tickFormatter={(day: string) => date(day, 'MMM d')}
          />
          <charts.YAxis
            tickLine={false}
            axisLine={false}
            width={40}
            tickFormatter={(value: number) => number(value)}
          />
          <charts.Tooltip cursor={{ className: 'fill-muted' }} content={<MovesTip days={days} />} />
          <charts.Bar dataKey="in" fill="var(--color-in)" radius={[4, 4, 0, 0]} />
          <charts.Bar dataKey="out" fill="var(--color-out)" radius={[4, 4, 0, 0]} />
        </charts.BarChart>
      </ChartContainer>
    );
  };
