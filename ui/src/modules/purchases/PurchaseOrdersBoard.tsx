import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { IconCalendar, IconTruckDelivery } from '@tabler/icons-react';
import { Board, BranchesInline, CompaniesInline, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  CARD_DAY,
  CardFact,
  CardFacts,
  CardHead,
  CardLine,
  StatusBoard,
  StatusColumn,
  type StatusMove,
} from '~/components/StatusBoard.tsx';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { PURCHASE_STATUSES, STATUS_INFO } from './status.tsx';
import { useOrderSteps } from './useOrderSteps.ts';
import {
  CURRENCY,
  PURCHASE_ORDER_TYPE,
  type PurchaseOrderRow,
  type PurchaseStatus,
  usePurchaseOrders,
} from './usePurchaseOrders.ts';

export const PURCHASE_ORDERS_DISPLAY = 'retail-purchase-orders';

const COLORS: Record<PurchaseStatus, string> = {
  draft: '#64748b',
  ordered: '#3b82f6',
  received: '#22c55e',
  cancelled: '#a1a1aa',
};

type Row = PurchaseOrderRow;

const OrderCard = ({ item: order }: { item: Row }) => {
  const { open } = useOpenRecord();
  const { currency, date, number } = useFormat();

  return (
    <Board.Card
      id={order.id}
      title={order.number}
      onOpen={() => open({ contentType: PURCHASE_ORDER_TYPE, contentId: order.id })}
    >
      <CardHead name={order.number} figure={currency(order.total, CURRENCY)} />
      <CardLine>
        <CompaniesInline contacts={contactSearchQueries} companyIds={[order.supplierId]} />
      </CardLine>
      <CardLine muted>
        <BranchesInline units={unitQueries} branchIds={[order.branchId]} />
      </CardLine>
      <CardFacts>
        {order.expectedAt && (
          <CardFact icon={IconCalendar}>{date(order.expectedAt, CARD_DAY)}</CardFact>
        )}
        <CardFact icon={IconTruckDelivery}>
          {number(order.receivedQuantity)}/{number(order.quantity)}
        </CardFact>
      </CardFacts>
    </Board.Card>
  );
};

const HINTS: Partial<Record<PurchaseStatus, { key: string; label: string }>> = {
  ordered: { key: 'hint-send', label: 'From Draft: sends it' },
  received: { key: 'hint-receive', label: 'From Ordered: opens it to receive' },
  cancelled: { key: 'hint-cancel', label: 'From Ordered: cancels it' },
};

const useStatusTitle = () => {
  const { t } = useTranslation('retail');

  return (id: string) => {
    const status = PURCHASE_STATUSES.find((one) => one === id);

    return status ? t(STATUS_INFO[status].key, STATUS_INFO[status].label) : id;
  };
};

const OrderColumn = ({ status }: { status: PurchaseStatus }) => {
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
      query={usePurchaseOrders(status)}
      Card={OrderCard}
    />
  );
};

export const PurchaseOrdersBoard = () => {
  const steps = useOrderSteps();
  const { open } = useOpenRecord();

  const titleOf = useStatusTitle();
  const manages = useCan()(PERMISSIONS.purchaseManage);

  const all: StatusMove<PurchaseStatus>[] = [
    { from: 'draft', to: 'ordered', run: steps.send },
    { from: 'ordered', to: 'cancelled', run: steps.cancel },
    {
      from: 'ordered',
      to: 'received',
      run: (id) => open({ contentType: PURCHASE_ORDER_TYPE, contentId: id }),
    },
  ];

  const moves = manages ? all : all.filter((move) => move.to === 'received');

  return (
    <StatusBoard moves={moves} titleOf={titleOf}>
      {PURCHASE_STATUSES.map((status) => (
        <OrderColumn key={status} status={status} />
      ))}
    </StatusBoard>
  );
};
