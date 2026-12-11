import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { IconCash, IconMap2 } from '@tabler/icons-react';
import { Board, CompaniesInline, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import {
  CardFact,
  CardFacts,
  CardHead,
  CardLine,
  StatusBoard,
  StatusColumn,
  type StatusMove,
} from '~/components/StatusBoard.tsx';
import {
  B2B_STORE_TYPE,
  type B2bStore,
  STORE_STATUS_INFO,
  STORE_STATUSES,
  type StoreStatus,
  useStores,
  useTermsText,
} from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';

export const STORES_DISPLAY = 'retail-b2b-stores';

const COLORS: Record<StoreStatus, string> = {
  pending: '#f59e0b',
  active: '#22c55e',
  rejected: '#64748b',
  blocked: '#ef4444',
};

const StoreCard = ({ item: store }: { item: B2bStore }) => {
  const { open } = useOpenRecord();
  const { currency } = useFormat();
  const terms = useTermsText();
  const credit = store.status === 'pending' ? store.requestedCreditLimit : store.creditLimit;

  return (
    <Board.Card
      id={store.id}
      title={store.registerNumber || store.companyId}
      onOpen={() => open({ contentType: B2B_STORE_TYPE, contentId: store.id })}
    >
      <CardHead
        name={<CompaniesInline companyIds={[store.companyId]} contacts={contactSearchQueries} />}
      />
      {store.address && <CardLine>{store.address}</CardLine>}
      <CardFacts>
        {store.zoneCode && <CardFact icon={IconMap2}>{store.zoneCode}</CardFact>}
        <CardFact icon={IconCash}>
          {currency(credit, CURRENCY)} · {terms(store.creditDays)}
        </CardFact>
      </CardFacts>
    </Board.Card>
  );
};

const HINTS: Partial<Record<StoreStatus, { key: string; label: string }>> = {
  active: { key: 'hint-approve', label: 'Opens the decision to approve' },
  rejected: { key: 'hint-reject', label: 'From Waiting: opens the decision to reject' },
  blocked: { key: 'hint-block', label: 'From Active: opens the decision to block' },
};

const useStatusTitle = () => {
  const { t } = useTranslation('retail');

  return (id: string) => {
    const status = STORE_STATUSES.find((one) => one === id);

    return status ? t(STORE_STATUS_INFO[status].key, STORE_STATUS_INFO[status].label) : id;
  };
};

const StoreColumn = ({ status }: { status: StoreStatus }) => {
  const { t } = useTranslation('retail');
  const titleOf = useStatusTitle();
  const hint = HINTS[status];

  return (
    <StatusColumn
      id={status}
      title={titleOf(status)}
      hint={hint && t(hint.key, hint.label)}
      color={COLORS[status]}
      empty={t('board-empty', 'Nothing here')}
      query={useStores(status)}
      Card={StoreCard}
    />
  );
};

export const StoresBoard = () => {
  const steps = useB2bSteps();
  const titleOf = useStatusTitle();

  const moves: StatusMove<StoreStatus>[] = [
    { from: 'pending', to: 'active', run: steps.decide },
    { from: 'pending', to: 'rejected', run: steps.decide },
    { from: 'active', to: 'blocked', run: steps.decide },
    { from: 'blocked', to: 'active', run: steps.decide },
    { from: 'rejected', to: 'active', run: steps.decide },
  ];

  return (
    <StatusBoard moves={moves} titleOf={titleOf}>
      {STORE_STATUSES.map((status) => (
        <StoreColumn key={status} status={status} />
      ))}
    </StatusBoard>
  );
};
