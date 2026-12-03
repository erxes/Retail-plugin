import { Badge, type BadgeProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { PurchaseStatus } from './usePurchaseOrders.ts';

export const PURCHASE_STATUSES: PurchaseStatus[] = ['draft', 'ordered', 'received', 'cancelled'];

export const STATUS_INFO: Record<
  PurchaseStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  draft: { key: 'po-draft', label: 'Draft', variant: 'secondary' },
  ordered: { key: 'po-ordered', label: 'Ordered', variant: 'info' },
  received: { key: 'po-received', label: 'Received', variant: 'success' },
  cancelled: { key: 'po-cancelled', label: 'Cancelled', variant: 'muted' },
};

export const PurchaseStatusBadge = ({ status }: { status: PurchaseStatus }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};
