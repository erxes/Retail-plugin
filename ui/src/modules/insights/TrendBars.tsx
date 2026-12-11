import { type ChartConfig, ChartContainer, formatAmount, useFormat, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type * as Recharts from 'recharts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import type { InsightCharts } from './useInsights.ts';

type Day = InsightCharts['days'][number];

const short = (minor: number) => formatAmount(minor / 100, 'short');

const TrendTip = ({ days, active, label }: { days: Day[]; active?: boolean; label?: unknown }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const money = useMoney();
  const day = days.find((row) => row.day === label);

  if (!active || !day) return null;

  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{date(day.day, 'PP')}</span>
      <span className="tabular-nums">{money(day.amount, CURRENCY)}</span>
      <span className="text-muted-foreground">
        {t('insights-orders', { count: day.orders, defaultValue: '{{count}} orders' })}
      </span>
    </div>
  );
};

type TrendBarsProps = { days: Day[]; thisWeek: number };

export const trendBarsWith =
  (charts: typeof Recharts) =>
  ({ days, thisWeek }: TrendBarsProps) => {
    const { t } = useTranslation('retail');
    const { date } = useFormat();

    const config = {
      earlier: { label: t('insights-earlier', 'Earlier'), color: 'var(--chart-200)' },
      week: { label: t('insights-this-week', 'This week'), color: 'var(--chart-500)' },
    } satisfies ChartConfig;

    const bars = days.map((day, index) => {
      const recent = index >= days.length - thisWeek;

      return { day: day.day, earlier: recent ? 0 : day.amount, week: recent ? day.amount : 0 };
    });

    return (
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <charts.BarChart responsive data={bars} margin={{ left: 0, right: 0, top: 4 }}>
          <charts.CartesianGrid vertical={false} />
          <charts.XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tickFormatter={(day: string) => date(day, 'MMM d')}
          />
          <charts.YAxis tickLine={false} axisLine={false} width={48} tickFormatter={short} />
          <charts.Tooltip cursor={{ className: 'fill-muted' }} content={<TrendTip days={days} />} />
          <charts.Bar
            dataKey="earlier"
            stackId="day"
            fill="var(--color-earlier)"
            radius={[4, 4, 0, 0]}
          />
          <charts.Bar dataKey="week" stackId="day" fill="var(--color-week)" radius={[4, 4, 0, 0]} />
        </charts.BarChart>
      </ChartContainer>
    );
  };
