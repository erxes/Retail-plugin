import { Badge } from 'erxes-ui';
import type { Cover } from '@/lib/types';

const STATUSES = {
  new: { label: 'Дуусаагүй', variant: 'warning' },
  reconf: { label: 'Оффис буцаасан', variant: 'warning' },
  confirm: { label: 'Дууссан', variant: 'success' },
} as const satisfies Record<Cover['status'], { label: string; variant: string }>;

export const COVER_STATUSES = ['new', 'reconf', 'confirm'] as const satisfies Cover['status'][];

export const COVER_STATUS_OPTIONS = COVER_STATUSES.map((value) => ({
  value,
  label: STATUSES[value].label,
}));

export const CoverStatusBadge = ({ status }: { status: Cover['status'] }) => (
  <Badge variant={STATUSES[status].variant}>{STATUSES[status].label}</Badge>
);

/** Finished here, and not at the office yet. */
export const isOnItsWay = (cover: Cover) =>
  cover.status === 'confirm' && cover.syncState === 'pending';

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
