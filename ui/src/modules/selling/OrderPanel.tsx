import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconArrowBackUp,
  IconBuilding,
  IconBuildingStore,
  IconCash,
  IconCircleCheck,
  IconCircleDot,
  IconNote,
  IconReceiptRefund,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  CompaniesInline,
  CustomersInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useMoney,
  useOpenRecord,
  useRecordPanel,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { RETURN_TYPE } from '@/returns/useReturns.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { OrderForm } from './OrderForm.tsx';
import { OrderLinesView } from './OrderLines.tsx';
import { PayForm } from './PayForm.tsx';
import { OrderStatusBadge } from './status.tsx';
import { type Order, PAYMENT_TAB, useOrder } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';

export const OrderNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => (
  <OrderForm
    kind={defaults['kind'] === 'pos' ? 'pos' : 'rep'}
    onSaved={(order) => onCreated(order.id)}
    onCancel={onCancel}
  />
);

export const OrderTitle = ({ contentId }: TRecordSlotProps) => {
  const order = useOrder(contentId);

  if (order.isPending) return <Skeleton className="h-4 w-32" />;

  if (!order.data) return <span className="truncate">{order.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{order.data.number}</span>
      <OrderStatusBadge status={order.data.status} />
    </span>
  );
};

const PaymentsSection = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();

  const paid: [string, number][] = [
    [t('cash', 'Cash'), order.cashAmount],
    [t('card', 'Card'), order.cardAmount],
    [t('mobile', 'Mobile'), order.mobileAmount],
    [t('credit', 'On credit'), order.creditAmount],
    [t('voucher-code', 'Gift voucher'), order.voucherAmount],
  ];

  if (!order.paidAt) return null;

  return (
    <PanelSection title={t('payment', 'Payment')}>
      {paid
        .filter(([, amount]) => amount > 0)
        .map(([label, amount]) => (
          <PanelField key={label} icon={IconCash} label={label}>
            <span className="px-2 text-xs tabular-nums">{money(amount, order.currency)}</span>
          </PanelField>
        ))}
    </PanelSection>
  );
};

const OrderFacts = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();

  return (
    <PanelSection title={t('order', 'Order')}>
      <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
        <span className="px-2">
          <OrderStatusBadge status={order.status} />
        </span>
      </PanelField>
      <PanelField icon={IconBuildingStore} label={t('branch', 'Branch')}>
        <span className="px-2 text-xs">
          <BranchesInline units={unitQueries} branchIds={[order.branchId]} />
        </span>
      </PanelField>
      {order.customerId && (
        <PanelField icon={IconUser} label={t('customer', 'Customer')}>
          <span className="px-2 text-xs">
            <CustomersInline customerIds={[order.customerId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      {order.companyId && (
        <PanelField icon={IconBuilding} label={t('company', 'Company')}>
          <span className="px-2 text-xs">
            <CompaniesInline companyIds={[order.companyId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      <PanelField icon={IconUser} label={t('sold-by', 'Sold by')}>
        <span className="flex items-center gap-2 px-2 text-xs">
          <MemberInline memberId={order.createdBy} members={memberQueries} />
          {dateTime(order.createdAt)}
        </span>
      </PanelField>
      {order.note && (
        <PanelField icon={IconNote} label={t('note', 'Note')}>
          <span className="px-2 text-xs">{order.note}</span>
        </PanelField>
      )}
    </PanelSection>
  );
};

const OrderView = ({ order }: { order: Order }) => (
  <>
    <OrderFacts order={order} />
    <OrderLinesView order={order} />
    <PaymentsSection order={order} />
  </>
);

const useLoadedOrder = (contentId: string) => {
  const order = useOrder(contentId);

  if (order.isPending) return { view: <Spinner area="lg" /> };

  if (order.isError)
    return {
      view: (
        <p role="alert" className="p-3 text-xs text-destructive">
          {order.error.message}
        </p>
      ),
    };

  return { order: order.data };
};

export const OrderDetail = ({ contentId }: TRecordSlotProps) => {
  const { order, view } = useLoadedOrder(contentId);
  const sells = useCan()(PERMISSIONS.orderSell);

  if (!order) return view;

  if (sells && order.status === 'draft')
    return (
      <OrderForm
        key={order.updatedAt.toISOString()}
        kind={order.kind}
        order={order}
        before={<OrderLinesView order={order} />}
      />
    );

  return (
    <DetailScroll>
      <OrderView order={order} />
    </DetailScroll>
  );
};

export const OrderPayment = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { order, view } = useLoadedOrder(contentId);
  const sells = useCan()(PERMISSIONS.orderSell);

  if (!order) return view;

  if (!sells || (order.status !== 'draft' && order.status !== 'confirmed'))
    return (
      <DetailScroll>
        <PaymentsSection order={order} />
        {!order.paidAt && (
          <p className="p-3 text-xs text-muted-foreground">
            {t('order-not-payable', 'Only a draft or confirmed order is paid.')}
          </p>
        )}
      </DetailScroll>
    );

  return (
    <PayForm
      key={order.updatedAt.toISOString()}
      order={order}
      before={<OrderLinesView order={order} />}
    />
  );
};

export const OrderActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const order = useOrder(contentId).data;
  const steps = useSellingSteps();
  const panel = useRecordPanel();
  const { openNew } = useOpenRecord();
  const can = useCan();
  const sells = can(PERMISSIONS.orderSell);
  const takesBack = can(PERMISSIONS.orderReturn);
  const open = order?.status === 'draft' || order?.status === 'confirmed';

  return (
    <>
      {sells && order?.status === 'draft' && order.kind === 'rep' && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.confirm(contentId)}>
          <IconCircleCheck />
          {t('confirm', 'Confirm')}
        </Button>
      )}
      {sells && open && (
        <Button size="sm" variant="secondary" onClick={() => panel?.setTab(PAYMENT_TAB)}>
          <IconCash />
          {t('take-payment', 'Take payment')}
        </Button>
      )}
      {sells && order?.status === 'paid' && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => openNew(RETURN_TYPE, { orderId: contentId })}
        >
          <IconReceiptRefund />
          {t('ask-return', 'Return goods')}
        </Button>
      )}
      {takesBack && order?.status === 'paid' && (
        <Button
          size="sm"
          variant="secondary"
          disabled={steps.pending}
          onClick={() => steps.takeBack(contentId)}
        >
          <IconArrowBackUp />
          {t('take-back', 'Take back')}
        </Button>
      )}
      {takesBack && open && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('cancel-order', 'Cancel order')}
          disabled={steps.pending}
          onClick={() => steps.cancel(contentId)}
        >
          <IconX />
        </Button>
      )}
      {sells && order?.status === 'draft' && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.remove(contentId)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
