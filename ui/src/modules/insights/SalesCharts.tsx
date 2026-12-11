import { cn, useFormat, useMoney } from 'erxes-ui';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { Nothing, Tile } from '@/dashboard/Tile.tsx';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import type { InsightCharts } from './useInsights.ts';

const WEEK = 7;

const TrendBars = lazy(async () => {
  const [charts, { trendBarsWith }] = await Promise.all([
    import('recharts'),
    import('./TrendBars.tsx'),
  ]);

  return { default: trendBarsWith(charts) };
});

const sum = (days: InsightCharts['days']) => days.reduce((total, day) => total + day.amount, 0);

const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="flex flex-col">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-lg font-semibold tabular-nums">{value}</span>
    {note && <span className="text-xs text-muted-foreground">{note}</span>}
  </div>
);

type Day = InsightCharts['days'][number];

const TrendFigures = ({ days }: { days: Day[] }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const money = useMoney();
  const week = sum(days.slice(-WEEK));
  const before = sum(days.slice(-2 * WEEK, -WEEK));
  const change = before > 0 ? Math.round(((week - before) / before) * 100) : null;
  const orders = days.reduce((total, day) => total + day.orders, 0);

  return (
    <div className="mb-4 flex flex-wrap gap-8">
      <Figure
        label={t('insights-n-days', { count: days.length, defaultValue: '{{count}} days' })}
        value={money(sum(days), CURRENCY)}
        note={t('insights-orders', { count: orders, defaultValue: '{{count}} orders' })}
      />
      <Figure
        label={t('insights-this-week', 'This week')}
        value={money(week, CURRENCY)}
        note={
          change === null
            ? undefined
            : t('insights-vs-week', {
                change: `${change > 0 ? '+' : ''}${number(change)}%`,
                defaultValue: '{{change}} against the week before',
              })
        }
      />
    </div>
  );
};

const LegendDot = ({ tone, label }: { tone: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={cn('size-2 rounded-full', tone)} />
    {label}
  </span>
);

export const SalesTrend = ({ days }: { days: Day[] }) => {
  const { t } = useTranslation('retail');

  return (
    <Tile
      title={t('insights-trend-title', {
        count: days.length,
        defaultValue: 'Sales, last {{count}} days',
      })}
      to={paths.salesReport}
      more={t('sales-report', 'Sales report')}
    >
      <TrendFigures days={days} />
      {sum(days) === 0 ? (
        <Nothing>{t('insights-no-sales', 'No paid sales in these days')}</Nothing>
      ) : (
        <Suspense fallback={<div className="h-56" />}>
          <TrendBars days={days} thisWeek={WEEK} />
        </Suspense>
      )}
      <div className="mt-2 flex justify-end gap-4 text-xs text-muted-foreground">
        <LegendDot tone="bg-(--chart-200)" label={t('insights-earlier', 'Earlier')} />
        <LegendDot tone="bg-(--chart-500)" label={t('insights-this-week', 'This week')} />
      </div>
    </Tile>
  );
};

const STEPS = [
  'bg-muted',
  'bg-(--chart-100)',
  'bg-(--chart-200)',
  'bg-(--chart-300)',
  'bg-(--chart-400)',
  'bg-(--chart-600)',
];

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export const SalesHeatmap = ({ hours }: { hours: InsightCharts['hours'] }) => {
  const { t } = useTranslation('retail');
  const { date, number } = useFormat();
  const money = useMoney();
  const top = Math.max(0, ...hours.map((cell) => cell.amount));
  const byCell = new Map(hours.map((cell) => [`${cell.weekday}/${cell.hour}`, cell]));
  const first = Math.min(9, ...hours.map((cell) => cell.hour));
  const last = Math.max(21, ...hours.map((cell) => cell.hour));
  const shown = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const weekday = (day: number) => date(new Date(2024, 0, 1 + day), 'EEE');

  return (
    <Tile title={t('insights-heatmap', 'Busy hours, last 28 days')}>
      {top === 0 ? (
        <Nothing>{t('insights-no-sales', 'No paid sales in these days')}</Nothing>
      ) : (
        <div className="flex flex-col gap-1 overflow-x-auto">
          {WEEKDAYS.map((day) => (
            <div key={day} className="flex items-center gap-1">
              <span className="w-8 shrink-0 text-xs text-muted-foreground">{weekday(day)}</span>
              {shown.map((hour) => {
                const cell = byCell.get(`${day}/${hour}`);
                const step = cell ? Math.ceil((cell.amount / top) * (STEPS.length - 1)) : 0;

                return (
                  <span
                    key={hour}
                    className={cn('h-6 min-w-4 flex-1 rounded-sm', STEPS[step])}
                    title={`${weekday(day)} ${hour}:00 — ${
                      cell
                        ? `${money(cell.amount, CURRENCY)}, ${t('insights-orders', {
                            count: cell.orders,
                            defaultValue: '{{count}} orders',
                          })}`
                        : t('insights-no-orders', 'No orders')
                    }`}
                  />
                );
              })}
            </div>
          ))}
          <div className="flex items-center gap-1">
            <span className="w-8 shrink-0" />
            {shown.map((hour) => (
              <span key={hour} className="min-w-4 flex-1 text-center text-xs text-muted-foreground">
                {hour % 3 === 0 ? number(hour) : ''}
              </span>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-end gap-1 text-xs text-muted-foreground">
            {t('insights-fewer', 'Fewer')}
            {STEPS.map((step) => (
              <span key={step} className={cn('size-3 rounded-sm', step)} />
            ))}
            {t('insights-more', 'More')}
          </div>
        </div>
      )}
    </Tile>
  );
};
