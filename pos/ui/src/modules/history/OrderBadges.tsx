import { Badge, type BadgeProps } from 'erxes-ui';
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from '@/lib/constants';
import type { OrderStatus, OrderType } from '@/lib/types';

export type BadgeTone = NonNullable<BadgeProps['variant']>;

const STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  new: 'secondary',
  pending: 'warning',
  complete: 'success',
  return: 'destructive',
};

export const StatusBadge = ({ status }: { status: OrderStatus }) => (
  <Badge variant={STATUS_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>
);

export const TypeBadge = ({ type }: { type: OrderType }) => (
  <Badge variant="default">{ORDER_TYPE_LABELS[type]}</Badge>
);
