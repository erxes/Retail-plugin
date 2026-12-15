import { Badge } from 'erxes-ui';
import type { Cover } from '@/lib/types';

const STATUSES = {
  new: { label: 'Шинэ', variant: 'info' },
  reconf: { label: 'Дахин баталгаажуулах', variant: 'warning' },
  confirm: { label: 'Баталгаажсан', variant: 'success' },
} as const satisfies Record<Cover['status'], { label: string; variant: string }>;

export const COVER_STATUSES = ['new', 'reconf', 'confirm'] as const satisfies Cover['status'][];

export const COVER_STATUS_OPTIONS = COVER_STATUSES.map((value) => ({
  value,
  label: STATUSES[value].label,
}));

export const CoverStatusBadge = ({ status }: { status: Cover['status'] }) => (
  <Badge variant={STATUSES[status].variant}>{STATUSES[status].label}</Badge>
);

export const CoverSyncState = ({ cover }: { cover: Cover }) => {
  if (cover.status !== 'confirm') return null;

  if (cover.syncState === 'synced') return <span className="text-success-text">Илгээсэн</span>;

  if (cover.syncState === 'refused')
    return (
      <span className="truncate text-destructive-text" title={cover.syncError ?? undefined}>
        Татгалзсан: {cover.syncError}
      </span>
    );

  return <span className="text-muted-foreground">Илгээгээгүй</span>;
};
