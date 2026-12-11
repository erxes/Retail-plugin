import { Badge, type BadgeProps, RecordTableInlineCell } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { OrderStatus } from './useOrders.ts';

export const STATUS_INFO: Record<
  OrderStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  draft: { key: 'order-draft', label: 'Draft', variant: 'secondary' },
  confirmed: { key: 'order-confirmed', label: 'Confirmed', variant: 'info' },
  paid: { key: 'order-paid', label: 'Paid', variant: 'success' },
  returned: { key: 'order-returned', label: 'Returned', variant: 'warning' },
  cancelled: { key: 'order-cancelled', label: 'Cancelled', variant: 'muted' },
};

export const OrderStatusBadge = ({ status }: { status: OrderStatus }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

export const OrderStatusCell = ({ status }: { status: OrderStatus }) => (
  <RecordTableInlineCell>
    <OrderStatusBadge status={status} />
  </RecordTableInlineCell>
);
