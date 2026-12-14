import { IconRoute } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { OrdersList } from './OrdersList.tsx';

export const RepOrdersPage = () => {
  const { t } = useTranslation('retail');

  return (
    <OrdersList
      kind="rep"
      title={t('rep-orders', 'Sales rep orders')}
      icon={IconRoute}
      empty={{
        title: t('rep-orders-empty', 'No sales rep orders yet'),
        hint: t(
          'rep-orders-empty-hint',
          'Orders reps take at stores: the warehouse accepts and picks them, then they ship.',
        ),
      }}
    />
  );
};
