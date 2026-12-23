import { Badge, type BadgeProps, RecordTableInlineCell } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { OrderRow, OrderStatus } from './useOrders.ts';

interface Info {
  key: string;
  label: string;
  variant: BadgeProps['variant'];
}

export const STATUS_INFO: Record<OrderStatus, Info> = {
  draft: { key: 'order-draft', label: 'New', variant: 'info' },
  accepted: { key: 'order-accepted', label: 'Accepted', variant: 'secondary' },
  shipped: { key: 'order-shipped', label: 'Shipped', variant: 'warning' },
  delivered: { key: 'order-delivered', label: 'Delivered', variant: 'success' },
  cancelled: { key: 'order-cancelled', label: 'Cancelled', variant: 'muted' },
  returned: { key: 'order-returned', label: 'Returned', variant: 'destructive' },
};

/** Where an order came from: a till, a rep, a shop's own app, or a place asking for goods. */
export const ORDER_KINDS = [
  'pos',
  'rep',
  'portal',
  'transfer',
] as const satisfies OrderRow['kind'][];

export const KIND_INFO: Record<OrderRow['kind'], { key: string; label: string }> = {
  pos: { key: 'order-kind-pos', label: 'Till' },
  rep: { key: 'order-kind-rep', label: 'Sales rep, office' },
  portal: { key: 'order-kind-portal', label: 'Shop app' },
  transfer: { key: 'order-kind-transfer', label: 'Transfer' },
};

/** The steps of an order's day, as Today counts them and the orders list filters them. */
export const STEPS = [
  'draft',
  'accepted',
  'picking',
  'ready',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
] as const;

export type OrderStep = (typeof STEPS)[number];

export const STEP_INFO: Record<OrderStep, { key: string; label: string }> = {
  draft: { key: 'order-draft', label: 'New' },
  accepted: { key: 'order-accepted', label: 'Accepted' },
  picking: { key: 'step-picking', label: 'Picking' },
  ready: { key: 'order-ready', label: 'Ready' },
  shipped: { key: 'order-shipped', label: 'Shipped' },
  delivered: { key: 'order-delivered', label: 'Delivered' },
  cancelled: { key: 'order-cancelled', label: 'Cancelled' },
  returned: { key: 'order-returned', label: 'Returned' },
};

/** Accepted with every pick list done: a step no one sets, worked out from `readyAt`. */
const READY: Info = { key: 'order-ready', label: 'Ready', variant: 'success' };

type Stage = Pick<OrderRow, 'status' | 'readyAt'>;

const infoOf = ({ status, readyAt }: Stage) =>
  status === 'accepted' && readyAt ? READY : STATUS_INFO[status];

export const OrderStatusBadge = ({ order }: { order: Stage }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = infoOf(order);

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

export const OrderStatusCell = ({ order }: { order: Stage }) => (
  <RecordTableInlineCell>
    <OrderStatusBadge order={order} />
  </RecordTableInlineCell>
);

export const PAYMENTS = ['credit', 'cod'] as const satisfies NonNullable<OrderRow['payment']>[];

export const PAYMENT_INFO: Record<(typeof PAYMENTS)[number], { key: string; label: string }> = {
  credit: { key: 'payment-credit', label: 'On credit' },
  cod: { key: 'payment-cod', label: 'Cash on delivery' },
};
