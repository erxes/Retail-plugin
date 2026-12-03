import { unitQueries } from '@erxes/core-contract/client';
import { BranchesInline, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Nothing, Tile } from './Tile.tsx';
import type { Overview } from './useRetailSummary.ts';

const share = (value: number, top: number) => `${Math.round((value / Math.max(top, 1)) * 100)}%`;

const Legend = ({ tone, label }: { tone: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={`size-2 rounded-full ${tone}`} />
    {label}
  </span>
);

export const MovesChart = ({ days }: { days: Overview['days'] }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const top = Math.max(0, ...days.map((day) => Math.max(day.in, day.out)));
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
      {days.length === 0 ? (
        <Nothing>{t('moves-empty', 'Nothing moved yet')}</Nothing>
      ) : (
        <div className="flex h-44 items-end gap-1.5 border-b">
          {days.map((day) => (
            <div
              key={day.day}
              className="flex h-full flex-1 flex-col justify-end"
              title={`${day.day}: +${number(day.in)} / −${number(day.out)}`}
            >
              <div className="flex h-full items-end justify-center gap-0.5">
                <div
                  className="h-(--bar) w-full max-w-3 rounded-t bg-primary"
                  style={{ '--bar': share(day.in, top) }}
                />
                <div
                  className="h-(--bar) w-full max-w-3 rounded-t bg-muted-foreground/40"
                  style={{ '--bar': share(day.out, top) }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{days[0]?.day.slice(5)}</span>
        <div className="flex gap-4">
          <Legend tone="bg-primary" label={t('came-in', 'Came in')} />
          <Legend tone="bg-muted-foreground/40" label={t('went-out', 'Went out')} />
        </div>
        <span>{days.at(-1)?.day.slice(5)}</span>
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
