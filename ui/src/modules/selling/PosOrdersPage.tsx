import { IconCashRegister } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { OrdersList } from './OrdersList.tsx';

export const PosOrdersPage = () => {
  const { t } = useTranslation('retail');

  return (
    <OrdersList
      kind="pos"
      title={t('pos-orders', 'POS orders')}
      icon={IconCashRegister}
      empty={{
        title: t('pos-orders-empty', 'No POS orders yet'),
        hint: t('pos-orders-empty-hint', 'Sales rung up at the till show here.'),
      }}
    />
  );
};
