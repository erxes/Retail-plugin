import {
  IconAlertTriangle,
  IconBoxSeam,
  IconCalendarClock,
  IconCoins,
  IconLock,
  IconMapPin,
  IconShoppingCartPlus,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Figure } from './Tile.tsx';
import type { Overview } from './useRetailSummary.ts';

const StockFigures = ({ overview: { stock, held } }: { overview: Overview }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();

  return (
    <>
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
    </>
  );
};

const WorkFigures = ({
  overview: { reorder, lots, purchases, visits },
}: {
  overview: Overview;
}) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();

  return (
    <>
      <Figure
        icon={IconShoppingCartPlus}
        title={t('to-order', 'To reorder')}
        value={number(reorder.count)}
        note={t('to-order-note', 'Products below their minimum')}
        to={paths.stockLevels}
        tone={reorder.count > 0 ? 'warning' : 'success'}
      />
      <Figure
        icon={IconCalendarClock}
        title={t('lots-figure', 'Expired / expiring')}
        value={`${number(lots.expired)} / ${number(lots.soon)}`}
        note={t('lots-figure-note', 'Lots expired, and expiring within 30 days')}
        to={paths.lots}
        tone={lots.expired > 0 ? 'destructive' : lots.soon > 0 ? 'warning' : 'success'}
      />
      {purchases && (
        <Figure
          icon={IconTruckDelivery}
          title={t('awaited', 'Awaited deliveries')}
          value={number(purchases.awaited)}
          note={t('awaited-note', {
            overdue: purchases.overdue,
            value: currency(purchases.value, CURRENCY),
            defaultValue: '{{overdue}} overdue · {{value}} to arrive',
          })}
          to={paths.purchaseOrders}
          tone={purchases.overdue > 0 ? 'destructive' : 'default'}
        />
      )}
      {visits && (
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
      )}
    </>
  );
};

export const Figures = ({ overview }: { overview: Overview }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <StockFigures overview={overview} />
    <WorkFigures overview={overview} />
  </div>
);
