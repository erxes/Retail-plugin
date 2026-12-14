import {
  IconArrowBackUp,
  IconChecklist,
  IconPackageExport,
  IconReceiptRefund,
  IconTrash,
  IconTruckDelivery,
  IconX,
} from '@tabler/icons-react';
import {
  Button,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useOpenRecord,
  useRecordPanel,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { RETURN_TYPE } from '@/returns/useReturns.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { AcceptForm } from './AcceptForm.tsx';
import { DeliverForm } from './DeliverForm.tsx';
import { DeliveryFacts, OrderFacts, PaymentsSection, PickingSection } from './OrderFacts.tsx';
import { OrderForm } from './OrderForm.tsx';
import { OrderLinesView } from './OrderLines.tsx';
import { OrderStatusBadge } from './status.tsx';
import { ACCEPT_TAB, DELIVERY_TAB, type Order, type OrderKind, useOrder } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';

/** Selling takes `orderSell`; a transfer is a stock job. */
const editorOf = (kind: OrderKind) =>
  kind === 'transfer' ? PERMISSIONS.stockManage : PERMISSIONS.orderSell;

const kindOf = (value: unknown): Exclude<OrderKind, 'portal'> =>
  value === 'pos' || value === 'transfer' ? value : 'rep';

export const OrderNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => (
  <OrderForm
    kind={kindOf(defaults['kind'])}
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
      <OrderStatusBadge order={order.data} />
    </span>
  );
};

const OrderView = ({ order }: { order: Order }) => (
  <>
    <OrderFacts order={order} />
    <DeliveryFacts order={order} />
    <PickingSection order={order} />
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
  const can = useCan();

  if (!order) return view;

  if (order.status === 'draft' && can(editorOf(order.kind)))
    return (
      <OrderForm
        key={order.updatedAt.toISOString()}
        kind={kindOf(order.kind)}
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

const Note = ({ children }: { children: ReactNode }) => (
  <DetailScroll>
    <p className="p-3 text-xs text-muted-foreground">{children}</p>
  </DetailScroll>
);

export const OrderAccept = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { order, view } = useLoadedOrder(contentId);
  const accepts = useCan()(PERMISSIONS.orderAccept);

  if (!order) return view;

  if (!accepts || order.status !== 'draft')
    return <Note>{t('order-not-acceptable', 'The warehouse manager accepts a new order.')}</Note>;

  return <AcceptForm key={order.updatedAt.toISOString()} order={order} />;
};

export const OrderDelivery = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { order, view } = useLoadedOrder(contentId);
  const can = useCan();

  if (!order) return view;

  if (order.status !== 'shipped' || !(can(PERMISSIONS.orderAccept) || can(PERMISSIONS.tripDrive)))
    return (
      <Note>
        {t('order-not-deliverable', 'A shipped order is delivered by its driver or the counter.')}
      </Note>
    );

  return <DeliverForm key={order.updatedAt.toISOString()} order={order} />;
};

const FlowActions = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const steps = useSellingSteps();
  const panel = useRecordPanel();
  const can = useCan();
  const manages = can(PERMISSIONS.orderAccept);

  return (
    <>
      {manages && order.status === 'draft' && (
        <Button size="sm" onClick={() => panel?.setTab(ACCEPT_TAB)}>
          <IconChecklist />
          {t('accept', 'Accept')}
        </Button>
      )}
      {manages && order.status === 'accepted' && order.readyAt && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.ship(order.id)}>
          <IconPackageExport />
          {t('hand-over', 'Hand over')}
        </Button>
      )}
      {(manages || can(PERMISSIONS.tripDrive)) && order.status === 'shipped' && (
        <Button size="sm" onClick={() => panel?.setTab(DELIVERY_TAB)}>
          <IconTruckDelivery />
          {t('deliver', 'Delivered')}
        </Button>
      )}
    </>
  );
};

export const OrderActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const order = useOrder(contentId).data;
  const steps = useSellingSteps();
  const { openNew } = useOpenRecord();
  const can = useCan();

  if (!order) return null;

  const sale = order.kind !== 'transfer';
  const open = order.status === 'draft' || order.status === 'accepted';
  const takesBack = can(PERMISSIONS.orderReturn);
  const manages = can(PERMISSIONS.orderAccept) || takesBack;

  return (
    <>
      <FlowActions order={order} />
      {sale && order.status === 'delivered' && can(PERMISSIONS.orderSell) && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => openNew(RETURN_TYPE, { orderId: contentId })}
        >
          <IconReceiptRefund />
          {t('ask-return', 'Return goods')}
        </Button>
      )}
      {sale && takesBack && (order.status === 'shipped' || order.status === 'delivered') && (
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
      {open && (manages || (order.status === 'draft' && can(editorOf(order.kind)))) && (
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
      {order.status === 'draft' && can(editorOf(order.kind)) && (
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
