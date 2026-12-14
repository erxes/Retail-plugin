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
