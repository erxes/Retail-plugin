import { Badge, type BadgeProps, RecordTableInlineCell } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { ReturnStatus } from './useReturns.ts';

export const STATUS_INFO: Record<
  ReturnStatus,
  { key: string; label: string; variant: BadgeProps['variant'] }
> = {
  requested: { key: 'return-requested', label: 'Requested', variant: 'secondary' },
  approved: { key: 'return-approved', label: 'Approved', variant: 'info' },
  received: { key: 'return-received', label: 'Received', variant: 'success' },
  rejected: { key: 'return-rejected', label: 'Rejected', variant: 'muted' },
};

export const ReturnStatusBadge = ({ status }: { status: ReturnStatus }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

export const ReturnStatusCell = ({ status }: { status: ReturnStatus }) => (
  <RecordTableInlineCell>
    <ReturnStatusBadge status={status} />
  </RecordTableInlineCell>
);
