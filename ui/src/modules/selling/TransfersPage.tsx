import { IconTransfer } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { OrdersList } from './OrdersList.tsx';

export const TransfersPage = () => {
  const { t } = useTranslation('retail');

  return (
    <OrdersList
      kind="transfer"
      title={t('transfers', 'Transfers')}
      icon={IconTransfer}
      empty={{
        title: t('transfers-empty', 'No transfers yet'),
        hint: t(
          'transfers-empty-hint',
          'A store or warehouse asks a warehouse for goods: they leave when shipped and come in when delivered.',
        ),
      }}
    />
  );
};
