import { unitQueries } from '@erxes/core-contract/client';
import { BranchesInline, useFormat, useMoney } from 'erxes-ui';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Nothing, Tile } from './Tile.tsx';
import type { Overview } from './useRetailSummary.ts';

const share = (value: number, top: number) => `${Math.round((value / Math.max(top, 1)) * 100)}%`;

const MovesBars = lazy(async () => {
  const [charts, { movesBarsWith }] = await Promise.all([
    import('recharts'),
    import('./MovesBars.tsx'),
  ]);

  return { default: movesBarsWith(charts) };
});

const Legend = ({ tone, label }: { tone: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={`size-2 rounded-full ${tone}`} />
    {label}
  </span>
);

export const MovesChart = ({ days }: { days: Overview['days'] }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const came = days.reduce((sum, day) => sum + day.in, 0);
  const went = days.reduce((sum, day) => sum + day.out, 0);

  return (
    <Tile
      title={t('moves-14', 'In and out, last 14 days')}
      to={paths.documents}
      more={t('stock-documents', 'Stock documents')}
    >
      <div className="mb-4 flex flex-wrap gap-6">
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">{t('came-in', 'Came in')}</span>
          <span className="text-lg font-semibold tabular-nums">+{number(came)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">{t('went-out', 'Went out')}</span>
          <span className="text-lg font-semibold tabular-nums">−{number(went)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">{t('net', 'Net')}</span>
          <span className="text-lg font-semibold tabular-nums">{number(came - went)}</span>
        </div>
      </div>
      {came + went === 0 ? (
        <Nothing>{t('moves-empty', 'Nothing moved yet')}</Nothing>
      ) : (
        <Suspense fallback={<div className="h-48" />}>
          <MovesBars days={days} />
        </Suspense>
      )}
      <div className="mt-2 flex justify-end gap-4 text-xs text-muted-foreground">
        <Legend tone="bg-(--chart-500)" label={t('came-in', 'Came in')} />
        <Legend tone="bg-(--chart-200)" label={t('went-out', 'Went out')} />
      </div>
    </Tile>
  );
};

export const BranchBars = ({ branches }: { branches: Overview['branches'] }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();
  const top = Math.max(0, ...branches.map((branch) => branch.value));

  return (
    <Tile
      title={t('stock-by-branch', 'Stock by branch')}
      to={paths.balances}
      more={t('stock-balances', 'Stock balances')}
    >
      {branches.length === 0 ? (
        <Nothing>{t('stock-empty', 'Nothing in stock yet')}</Nothing>
      ) : (
        <ul className="flex flex-col gap-3">
          {branches.map((branch) => (
            <li key={branch.branchId} className="flex flex-col gap-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">
                  <BranchesInline units={unitQueries} branchIds={[branch.branchId]} />
                </span>
                <span className="text-muted-foreground tabular-nums">{number(branch.units)}</span>
                <span className="w-28 text-right font-medium tabular-nums">
                  {currency(branch.value, CURRENCY)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full w-(--bar) rounded-full bg-primary"
                  style={{ '--bar': share(branch.value, top) }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
};

export const BranchSales = ({
  branches,
}: {
  branches: NonNullable<Overview['sales']>['branches'];
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const top = Math.max(0, ...branches.map((branch) => branch.amount));

  return (
    <Tile
      title={t('sales-by-branch-today', 'Sales by branch today')}
      to={paths.salesReport}
      more={t('sales-report', 'Sales report')}
    >
      {branches.length === 0 ? (
        <Nothing>{t('no-sales-today', 'No paid sales yet today')}</Nothing>
      ) : (
        <ul className="flex flex-col gap-3">
          {branches.map((branch) => (
            <li key={branch.branchId} className="flex flex-col gap-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">
                  <BranchesInline units={unitQueries} branchIds={[branch.branchId]} />
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {t('insights-orders', { count: branch.orders, defaultValue: '{{count}} orders' })}
                </span>
                <span className="w-28 text-right font-medium tabular-nums">
                  {money(branch.amount, CURRENCY)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full w-(--bar) rounded-full bg-(--chart-500)"
                  style={{ '--bar': share(branch.amount, top) }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
};
