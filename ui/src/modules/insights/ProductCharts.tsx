import { unitQueries } from '@erxes/core-contract/client';
import { productQueries } from '@/products/productQueries.ts';
import { BranchesInline, cn, ProductsInline, useFormat, useMoney, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { Nothing, Tile } from '@/dashboard/Tile.tsx';
import { PRODUCT_TYPE } from '@/products/useProducts.ts';
import { CURRENCY } from '~/components/currency.ts';
import type { InsightCharts } from './useInsights.ts';

type Abc = InsightCharts['classes'][number]['abc'];

const ABC_TONE: Record<Abc, string> = {
  A: 'bg-(--chart-600)',
  B: 'bg-(--chart-400)',
  C: 'bg-(--chart-200)',
};

const share = (value: number, top: number) => `${Math.min(100, (value / Math.max(top, 1)) * 100)}%`;

const Product = ({ id }: { id: string }) => {
  const { open } = useOpenRecord();

  return (
    <button
      type="button"
      className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
      onClick={() => open({ contentType: PRODUCT_TYPE, contentId: id })}
    >
      <ProductsInline productIds={[id]} productQueries={productQueries} />
    </button>
  );
};

export const AbcChart = ({ products, classes }: Pick<InsightCharts, 'products' | 'classes'>) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const top = Math.max(0, ...products.map((product) => product.amount));
  const total = classes.reduce((sum, abc) => sum + abc.amount, 0);

  const hints: Record<Abc, string> = {
    A: t('insights-abc-a', 'make 80% of sales'),
    B: t('insights-abc-b', 'the next 15%'),
    C: t('insights-abc-c', 'the last 5%'),
  };

  return (
    <Tile title={t('insights-abc', 'ABC: what sales rest on')}>
      {products.length === 0 ? (
        <Nothing>{t('insights-no-sales', 'No paid sales in these days')}</Nothing>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {classes.map((abc) => (
              <div key={abc.abc} className="flex flex-col gap-0.5 rounded-md border p-2">
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <span className={cn('size-2 rounded-full', ABC_TONE[abc.abc])} />
                  {t('insights-abc-class', { abc: abc.abc, defaultValue: 'Class {{abc}}' })}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {t('insights-products', {
                    count: abc.products,
                    defaultValue: '{{count}} products',
                  })}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {total > 0 ? `${Math.round((abc.amount / total) * 100)}%` : '0%'} ·{' '}
                  {hints[abc.abc]}
                </span>
              </div>
            ))}
          </div>
          <ul className="flex flex-col gap-2.5">
            {products.map((product) => (
              <li key={product.productId} className="flex flex-col gap-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-4 font-medium text-muted-foreground">{product.abc}</span>
                  <Product id={product.productId} />
                  <span className="w-28 text-right font-medium tabular-nums">
                    {money(product.amount, CURRENCY)}
                  </span>
                </div>
                <div className="ml-6 h-1.5 rounded-full bg-muted">
                  <div
                    className={cn('h-full w-(--bar) rounded-full', ABC_TONE[product.abc])}
                    style={{ '--bar': share(product.amount, top) }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tile>
  );
};

const SCALE_DAYS = 30;

const LOW_DAYS = 3;

const SOON_DAYS = 7;

const coverTone = (days: number) => {
  if (days < LOW_DAYS) return { bar: 'bg-destructive', text: 'text-destructive-text' };

  if (days < SOON_DAYS) return { bar: 'bg-warning', text: 'text-warning-text' };

  return { bar: 'bg-(--chart-300)', text: 'text-muted-foreground' };
};

export const CoverageChart = ({ coverage }: Pick<InsightCharts, 'coverage'>) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <Tile
      title={t('insights-coverage', 'Days of stock left')}
      to={paths.balances}
      more={t('stock-balances', 'Stock balances')}
    >
      {coverage.length === 0 ? (
        <Nothing>{t('insights-no-cover', 'Nothing sold in the last two weeks')}</Nothing>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {coverage.map((row) => {
            const tone = coverTone(row.days);

            return (
              <li key={`${row.branchId}/${row.productId}`} className="flex flex-col gap-1 text-xs">
                <div className="flex items-center gap-2">
                  <Product id={row.productId} />
                  <span className="max-w-32 truncate text-muted-foreground">
                    <BranchesInline units={unitQueries} branchIds={[row.branchId]} />
                  </span>
                  <span
                    className="w-16 text-right text-muted-foreground tabular-nums"
                    title={t('insights-per-day', 'Sold a day')}
                  >
                    {number(row.perDay, { maxDecimals: 1 })}/{t('insights-day', 'day')}
                  </span>
                  <span className={cn('w-20 text-right font-medium tabular-nums', tone.text)}>
                    {row.onHand > 0
                      ? t('insight-days', { count: row.days, defaultValue: '{{count}} days' })
                      : t('insight-out', 'Out of stock')}
                  </span>
                </div>
                <div className="relative h-1.5 rounded-full bg-muted">
                  <div
                    className={cn('h-full w-(--bar) rounded-full', tone.bar)}
                    style={{ '--bar': share(row.days, SCALE_DAYS) }}
                  />
                  <span
                    className="absolute -top-0.5 left-(--mark) h-2.5 w-px bg-foreground/40"
                    style={{ '--mark': share(SOON_DAYS, SCALE_DAYS) }}
                  />
                </div>
              </li>
            );
          })}
          <li className="mt-1 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
            <span className="h-2.5 w-px bg-foreground/40" />
            {t('insights-week-mark', 'a week')}
          </li>
        </ul>
      )}
    </Tile>
  );
};
