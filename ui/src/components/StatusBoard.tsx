import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { Icon } from '@tabler/icons-react';
import { Board, type BoardMove, cn } from 'erxes-ui';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useErrorText } from './LoadError.tsx';

export const withStatus = (filter: string | undefined, status: string | undefined) => {
  if (!status) return filter;

  const rule = JSON.stringify({ path: 'subject.status', op: 'eq', value: status });

  return `{"match":"all","rules":[${filter ? `${rule},${filter}` : rule}]}`;
};

interface Page<T> {
  items: T[];
  nextCursor: unknown;
}

export const StatusColumn = <T extends { id: string }>({
  id,
  title,
  color,
  empty,
  hint,
  query,
  Card,
}: {
  id: string;
  title: string;
  color: string;
  hint?: string;
  empty: string;
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>>;
  Card: ComponentType<{ item: T }>;
}) => {
  const errorText = useErrorText();
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Board.Column
      id={id}
      title={title}
      color={color}
      count={query.isPending ? '·' : `${items.length}${query.hasNextPage ? '+' : ''}`}
      subtitle={hint}
      loading={query.isPending}
      error={query.error ? errorText(query.error) : undefined}
      empty={empty}
      pages={query}
    >
      {items.map((item) => (
        <Card key={item.id} item={item} />
      ))}
    </Board.Column>
  );
};

export interface StatusMove<S extends string> {
  from: S;
  to: S;
  run: (id: string) => void;
}

const NOTE_MS = 4000;

export const StatusBoard = <S extends string>({
  moves,
  titleOf,
  children,
}: {
  moves: StatusMove<S>[];
  titleOf: (columnId: string) => string;
  children: ReactNode;
}) => {
  const { t } = useTranslation('retail');
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!note) return;

    const timer = setTimeout(() => setNote(null), NOTE_MS);

    return () => clearTimeout(timer);
  }, [note]);

  const onMove = ({ id, fromColumnId, columnId }: BoardMove) => {
    const move = moves.find(({ from, to }) => from === fromColumnId && to === columnId);

    if (move) {
      setNote(null);
      move.run(id);

      return;
    }

    setNote(
      t('move-refused', {
        from: titleOf(fromColumnId),
        to: titleOf(columnId),
        defaultValue: "A card can't move from {{from}} to {{to}}",
      }),
    );
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Board onMove={onMove}>{children}</Board>
      {note && (
        <output className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <span className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
            {note}
          </span>
        </output>
      )}
    </div>
  );
};

export const CARD_DAY = 'MM.dd';

export const CardHead = ({ name, figure }: { name: ReactNode; figure?: ReactNode }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
    <span className="min-w-0 truncate text-sm font-medium">{name}</span>
    {figure && <span className="shrink-0 text-xs font-medium tabular-nums">{figure}</span>}
  </div>
);

export const CardLine = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <div className={cn('min-w-0 truncate text-xs', muted && 'text-muted-foreground')}>{children}</div>
);

export const CardFacts = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
    {children}
  </div>
);

export const CardFact = ({ icon: FactIcon, children }: { icon: Icon; children: ReactNode }) => (
  <span className="flex min-w-0 items-center gap-1 tabular-nums">
    <FactIcon className="size-3.5 shrink-0" />
    <span className="truncate">{children}</span>
  </span>
);
