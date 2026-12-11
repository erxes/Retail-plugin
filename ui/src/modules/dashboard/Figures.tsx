import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconBoxSeam,
  IconCalendarClock,
  IconCash,
  IconCoins,
  IconLock,
  IconMapPin,
  IconReceipt,
} from '@tabler/icons-react';
import { useFormat, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { Sparkline } from '@/insights/Sparkline.tsx';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Figure } from './Tile.tsx';
import type { Overview } from './useRetailSummary.ts';

type Sales = NonNullable<Overview['sales']>;

const WEEK = 7;

const changeOf = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 100) : undefined;

const useDelta = () => {
  const { number } = useFormat();

  return (change: number | undefined) =>
    change === undefined
      ? undefined
      : { change, label: `${change > 0 ? '+' : ''}${number(change)}%` };
};

const SalesFigures = ({ sales, asOf }: { sales: Sales; asOf: number }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const money = useMoney();
  const delta = useDelta();
  const today = sales.days.at(-1) ?? { day: '', amount: 0, orders: 0 };
  const weekAgo = sales.days.at(-1 - WEEK);
  const basket = today.orders > 0 ? Math.round(today.amount / today.orders) : 0;

  return (
    <>
      <Figure
        icon={IconCash}
        title={t('sales-today', 'Sales today')}
        value={money(today.amount, CURRENCY)}
        delta={delta(changeOf(today.amount, weekAgo?.amount ?? 0))}
        note={t('sales-today-note', 'against the same day last week')}
        to={paths.posOrders}
        trend={
          <Sparkline
            series={sales.days.map((day) => day.amount)}
            asOf={asOf}
            label={t('sales-14', 'Sales, last 14 days')}
            format={(value) => money(value, CURRENCY)}
          />
        }
      />
      <Figure
        icon={IconReceipt}
        title={t('orders-today', 'Orders today')}
        value={number(today.orders)}
        note={t('orders-today-note', {
          basket: money(basket, CURRENCY),
          defaultValue: '{{basket}} a basket on average',
        })}
        to={paths.posOrders}
        trend={
          <Sparkline
            series={sales.days.map((day) => day.orders)}
            asOf={asOf}
            label={t('orders-14', 'Orders, last 14 days')}
            format={(value) => number(value)}
          />
        }
      />
      <Figure
        icon={IconArrowBackUp}
        title={t('open-returns', 'Open returns')}
        value={number(sales.openReturns)}
        note={t('open-returns-note', 'Asked for or approved, not yet taken back')}
        to={paths.returns}
        tone={sales.openReturns > 0 ? 'warning' : 'default'}
      />
    </>
  );
};

const StockValue = ({ stock }: { stock: Overview['stock'] }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();

  return (
    <Figure
      icon={IconCoins}
      title={t('stock-value', 'Stock value')}
      value={currency(stock.value, CURRENCY)}
      note={t('stock-value-note', {
        units: number(stock.units),
        defaultValue: '{{units}} units on hand',
      })}
      to={paths.balances}
    />
  );
};

const StockFigures = ({ overview: { stock, held, lots, visits } }: { overview: Overview }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <>
      <Figure
        icon={IconBoxSeam}
        title={t('in-stock', 'In stock')}
        value={number(stock.inStock)}
        note={t('in-stock-note', 'Products by branch with stock')}
        to={paths.balances}
      />
      <Figure
        icon={IconLock}
        title={t('held', 'Held by orders')}
        value={number(held.quantity)}
        note={t('held-note', { count: held.orders, defaultValue: 'Held by {{count}} open orders' })}
        to={paths.reservations}
      />
      <Figure
        icon={IconAlertTriangle}
        title={t('below-zero', 'Below zero')}
        value={number(stock.belowZero)}
        note={t('below-zero-note', 'Sold before they were received: count or receive them')}
        to={paths.balances}
        tone={stock.belowZero > 0 ? 'destructive' : 'success'}
      />
      {visits ? (
        <Figure
          icon={IconMapPin}
          title={t('visits-today', 'Store visits today')}
          value={`${number(visits.done)} / ${number(visits.planned + visits.inProgress + visits.done)}`}
          note={t('visits-today-note', {
            count: visits.inProgress,
            defaultValue: 'Done; {{count}} under way',
          })}
          to={paths.visits}
        />
      ) : (
        <Figure
          icon={IconCalendarClock}
          title={t('lots-figure', 'Expired / expiring')}
          value={`${number(lots.expired)} / ${number(lots.soon)}`}
          note={t('lots-figure-note', 'Lots expired, and expiring within 30 days')}
          to={paths.lots}
          tone={lots.expired > 0 ? 'destructive' : lots.soon > 0 ? 'warning' : 'success'}
        />
      )}
    </>
  );
};

export const Figures = ({ overview, asOf }: { overview: Overview; asOf: number }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {overview.sales && <SalesFigures sales={overview.sales} asOf={asOf} />}
    <StockValue stock={overview.stock} />
    <StockFigures overview={overview} />
  </div>
);
