import {
  IconArrowBackUp,
  IconChecklist,
  IconPackageExport,
  IconPrinter,
  IconReceiptRefund,
  IconTruckDelivery,
  IconX,
} from '@tabler/icons-react';
import {
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useOpenRecord,
  useRecordPanel,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { OrderNotes } from '@/notes/OrderNotes.tsx';
import { RETURN_TYPE } from '@/returns/useReturns.ts';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { type PanelAction, PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { AcceptForm } from './AcceptForm.tsx';
import { DeliverForm } from './DeliverForm.tsx';
import { DeliveryPayments } from './OrderAttempts.tsx';
import { DeliveryFacts, OrderFacts, PickingSection } from './OrderFacts.tsx';
import { OrderForm } from './OrderForm.tsx';
import { OrderLinesView } from './OrderLines.tsx';
import { OrderStatusBadge } from './status.tsx';
import { ACCEPT_TAB, DELIVERY_TAB, type Order, type OrderKind, useOrder } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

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

  if (!order.data) return order.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={order.data.number}>
      <OrderStatusBadge order={order.data} />
    </RecordTitle>
  );
};

const OrderView = ({ order }: { order: Order }) => (
  <>
    <OrderFacts order={order} />
    <DeliveryFacts order={order} />
    <PickingSection order={order} />
    <OrderLinesView order={order} />
    <DeliveryPayments order={order} />
    <OrderNotes orderId={order.id} />
  </>
);

const useLoadedOrder = (contentId: string) => {
  const order = useOrder(contentId);

  if (order.isPending) return { view: <Spinner area="lg" /> };

  if (order.isError)
    return {
      view: <LoadError error={order.error} className="p-3" />,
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
    <div className="p-3 text-xs text-muted-foreground">{children}</div>
  </DetailScroll>
);

export const OrderAccept = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const { order, view } = useLoadedOrder(contentId);
  const accepts = useCan()(PERMISSIONS.orderAccept);

  if (!order) return view;

  if (order.status !== 'draft')
    return (
      <Note>
        <span className="flex flex-wrap items-center gap-2">
          {order.acceptedAt
            ? t('order-accepted-already', {
                date: date(order.acceptedAt, 'yyyy.MM.dd HH:mm'),
                defaultValue: 'Accepted already, {{date}}. Now it is',
              })
            : t('order-not-accepted-now', 'There is nothing to accept: it is')}
          <OrderStatusBadge order={order} />
        </span>
      </Note>
    );

  if (!accepts)
    return <Note>{t('order-not-acceptable', 'The warehouse manager accepts a new order.')}</Note>;

  return <AcceptForm key={order.updatedAt.toISOString()} order={order} />;
};

/** Who finishes a shipped order: its driver or a manager delivers a sale; its place takes a transfer in. */
const useFinishes = () => {
  const can = useCan();

  return (order: Order) =>
    order.status === 'shipped' &&
    (order.kind === 'transfer'
      ? can(PERMISSIONS.stockManage) || can(PERMISSIONS.orderAccept) || can(PERMISSIONS.pickWork)
      : can(PERMISSIONS.orderAccept) || can(PERMISSIONS.tripDrive));
};

export const OrderDelivery = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { order, view } = useLoadedOrder(contentId);
  const finishes = useFinishes();

  if (!order) return view;

  if (order.status !== 'shipped')
    return (
      <Note>
        <span className="flex flex-wrap items-center gap-2">
          {order.deliveredAt
            ? t('order-delivered-already', 'Delivered. Now it is')
            : t('order-not-shipped', 'It is delivered once it has left the warehouse. Now it is')}
          <OrderStatusBadge order={order} />
        </span>
      </Note>
    );

  if (!finishes(order))
    return (
      <Note>
        {t('order-not-deliverable', 'A shipped order is delivered by its driver or the counter.')}
      </Note>
    );

  return <DeliverForm key={order.updatedAt.toISOString()} order={order} />;
};

/** What the member can do with the order as it stands, its next step first. */
const useOrderActions = (order: Order): (PanelAction | false)[] => {
  const { t } = useTranslation('retail');
  const steps = useSellingSteps();
  const panel = useRecordPanel();
  const { openNew } = useOpenRecord();
  const { remove } = useRecordActions();
  const can = useCan();
  const finishes = useFinishes();
  const { id, status } = order;
  const sale = order.kind !== 'transfer';
  const accepts = can(PERMISSIONS.orderAccept);
  const takesBack = can(PERMISSIONS.orderReturn);
  const drafts = status === 'draft' && can(editorOf(order.kind));
  const disabled = steps.pending;

  return [
    accepts &&
      status === 'draft' && {
        value: 'accept',
        label: t('accept', 'Accept'),
        icon: IconChecklist,
        tone: 'next',
        onSelect: () => panel?.setTab(ACCEPT_TAB),
      },
    accepts &&
      status === 'accepted' &&
      order.readyAt !== null && {
        value: 'ship',
        label: t('hand-over', 'Hand over'),
        icon: IconPackageExport,
        tone: 'next',
        disabled,
        onSelect: () => steps.ship(id),
      },
    finishes(order) && {
      value: 'finish',
      label: sale ? t('deliver', 'Delivered') : t('receive-transfer', 'Received'),
      icon: IconTruckDelivery,
      tone: 'next',
      onSelect: () => panel?.setTab(DELIVERY_TAB),
    },
    sale &&
      status !== 'draft' &&
      status !== 'cancelled' && {
        value: 'print',
        label: t('delivery-note', 'Delivery note'),
        icon: IconPrinter,
        onSelect: () => window.open(paths.printOrder(id), '_blank', 'noopener'),
      },
    sale &&
      status === 'delivered' &&
      can(PERMISSIONS.orderSell) && {
        value: 'ask-return',
        label: t('ask-return', 'Return goods'),
        icon: IconReceiptRefund,
        onSelect: () => openNew(RETURN_TYPE, { orderId: id }),
      },
    sale &&
      takesBack &&
      (status === 'shipped' || status === 'delivered') && {
        value: 'take-back',
        label: t('take-back', 'Take back'),
        icon: IconArrowBackUp,
        disabled,
        onSelect: () => steps.takeBack(id),
      },
    ((status === 'draft' && (accepts || takesBack || drafts)) ||
      (status === 'accepted' && (accepts || takesBack))) && {
      value: 'cancel',
      label: t('cancel-order', 'Cancel order'),
      icon: IconX,
      destructive: true,
      disabled,
      onSelect: () => steps.cancel(id),
    },
    drafts && remove(() => steps.remove(id), disabled),
  ];
};

const LoadedOrderActions = ({ order }: { order: Order }) => (
  <PanelActions actions={useOrderActions(order)} />
);

export const OrderActions = ({ contentId }: TRecordSlotProps) => {
  const order = useOrder(contentId).data;

  return order ? <LoadedOrderActions order={order} /> : null;
};
