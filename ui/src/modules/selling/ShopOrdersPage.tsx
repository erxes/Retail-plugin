import { IconBuildingStore } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { OrdersList } from './OrdersList.tsx';

export const ShopOrdersPage = () => {
  const { t } = useTranslation('retail');

  return (
    <OrdersList
      kind="portal"
      title={t('shop-orders', 'Shop orders')}
      icon={IconBuildingStore}
      empty={{
        title: t('shop-orders-empty', 'No shop orders yet'),
        hint: t(
          'shop-orders-empty-hint',
          'Orders shops place themselves in the shop portal: the warehouse accepts and picks them, then a trip delivers them.',
        ),
      }}
    />
  );
};
