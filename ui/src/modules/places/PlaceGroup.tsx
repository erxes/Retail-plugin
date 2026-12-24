import type { Icon } from '@tabler/icons-react';
import { Button, cn, RecordList } from 'erxes-ui';
import type { ReactNode } from 'react';

/** A name, opening its card where it has one, and a note in the room the name leaves. */
const Named = ({
  name,
  onOpen,
  note,
  bold = false,
}: {
  name: string;
  onOpen?: () => void;
  note?: string;
  bold?: boolean;
}) => {
  const look = cn('max-w-full shrink-0 truncate', bold ? 'font-semibold' : 'font-medium');

  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      {onOpen ? (
        <button type="button" className={cn(look, 'hover:underline')} onClick={onOpen}>
          {name}
        </button>
      ) : (
        <span className={look}>{name}</span>
      )}
      {note && (
        <span className="hidden min-w-0 truncate text-xs text-muted-foreground @3xl:inline">
          {note}
        </span>
      )}
    </span>
  );
};

/**
 * A line under a group's bar: what it is, who or what it goes with, and how much, each in line with
 * the ones above it. With little room it keeps the first two.
 */
export const PlaceLine = ({
  icon: LineIcon,
  name,
  onOpen,
  note,
  goesWith,
  amount,
}: {
  icon: Icon;
  name: string;
  /** Opens its card; a line without one is no record. */
  onOpen?: () => void;
  note?: string;
  goesWith: ReactNode;
  amount: ReactNode;
}) => (
  <div className="grid w-full min-w-0 max-w-6xl grid-cols-2 items-center gap-4 pl-2 @2xl:grid-cols-12">
    <div className="flex min-w-0 items-center gap-2.5 @2xl:col-span-5">
      <LineIcon className="size-4 shrink-0 text-muted-foreground" />
      <Named name={name} onOpen={onOpen} note={note} />
    </div>
    <div className="flex min-w-0 @2xl:col-span-4">{goesWith}</div>
    <div className="hidden min-w-0 @2xl:col-span-3 @2xl:flex">{amount}</div>
  </div>
);

/** What is done with a group, on its bar: with little room its words give way to the group's name. */
export const GroupAction = ({
  icon: ActionIcon,
  label,
  muted = false,
  onSelect,
}: {
  icon: Icon;
  label: string;
  muted?: boolean;
  onSelect: () => void;
}) => (
  <Button variant="ghost" size="sm" aria-label={label} title={label} onClick={onSelect}>
    <ActionIcon />
    <span className={cn('hidden @2xl:inline', muted && 'text-muted-foreground')}>{label}</span>
  </Button>
);

/** A warehouse, or all the stores: a bar that names it and has what is done there, over its lines. */
export const PlaceGroup = <T extends { id: string; name: string }>({
  id,
  icon: GroupIcon,
  name,
  onOpen,
  note,
  actions,
  lines,
  renderLine,
}: {
  id: string;
  icon: Icon;
  name: string;
  onOpen?: () => void;
  note?: string;
  actions: ReactNode;
  lines: T[];
  renderLine: (line: T) => ReactNode;
}) => (
  <section aria-label={name}>
    <div className="sticky top-0 z-10 flex h-11 items-center gap-2.5 border-b bg-muted px-4 text-sm">
      <GroupIcon className="size-4.5 shrink-0 text-primary-text" />
      <Named name={name} onOpen={onOpen} note={note} bold />
      <span className="flex shrink-0 items-center gap-1">{actions}</span>
    </div>
    <RecordList
      groups={[{ id, label: name, rows: lines }]}
      grouped={false}
      selectable={false}
      rowId={(line) => line.id}
      rowLabel={(line) => line.name}
      renderRow={renderLine}
    />
  </section>
);
