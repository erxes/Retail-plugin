import type { Icon } from '@tabler/icons-react';
import {
  Avatar,
  Empty,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  RelativeDateDisplay,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useConfig } from '@/hooks/useConfig';

export type Paging = {
  isLoading: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

export const PagedTable = <T extends { id: string }>({
  tableId,
  columns,
  rows,
  paging,
  stickyColumns,
  empty,
}: {
  tableId: string;
  columns: RecordTableColumnDef<T>[];
  rows: T[];
  paging: Paging;
  stickyColumns: string[];
  empty: ReactNode;
}) => (
  <RecordTable.Provider
    columns={columns}
    data={rows}
    stickyColumns={stickyColumns}
    tableId={tableId}
    className="m-3"
  >
    <RecordTable.CursorProvider
      dataLength={rows.length}
      hasNextPage={paging.hasNextPage}
      loading={paging.isLoading}
    >
      <RecordTable>
        <RecordTable.Header />
        <RecordTable.Body>
          {paging.isLoading ? <RecordTable.RowSkeleton rows={12} /> : <RecordTable.RowList />}
          <RecordTable.CursorForwardSkeleton
            handleFetchMore={() => {
              if (!paging.isFetchingNextPage) void paging.fetchNextPage();
            }}
          />
        </RecordTable.Body>
      </RecordTable>
    </RecordTable.CursorProvider>
    {!paging.isLoading && rows.length === 0 && (
      <div className="absolute inset-x-0 top-1/4">{empty}</div>
    )}
  </RecordTable.Provider>
);

export const uniqueRows = <T extends { id: string }>(pages: T[][]) => {
  const rows = new Map<string, T>();

  for (const page of pages) for (const row of page) if (!rows.has(row.id)) rows.set(row.id, row);

  return [...rows.values()];
};

export const ListEmpty = ({
  icon: EmptyIcon,
  title,
  description,
}: {
  icon: Icon;
  title: string;
  description: ReactNode;
}) => (
  <Empty>
    <Empty.Header>
      <Empty.Media variant="icon">
        <EmptyIcon />
      </Empty.Media>
      <Empty.Title>{title}</Empty.Title>
      <Empty.Description>{description}</Empty.Description>
    </Empty.Header>
  </Empty>
);

export const column = <T extends object>(
  id: string,
  label: string,
  icon: Icon,
  size: number,
  cell: (row: T) => ReactNode,
): RecordTableColumnDef<T> => ({
  id,
  header: () => <RecordTable.InlineHead icon={icon} label={label} />,
  size,
  cell: ({ row }) => cell(row.original),
});

export const moreColumn = <T extends object>(
  cell: (row: T) => ReactNode,
): RecordTableColumnDef<T> => ({
  id: 'more',
  size: 33,
  enableHiding: false,
  enableResizing: false,
  header: () => <RecordTable.ColumnSelector />,
  cell: ({ row }) => cell(row.original),
});

export const NameCell = ({ children, onOpen }: { children: ReactNode; onOpen: () => void }) => (
  <RecordTableInlineCell>
    <RecordTableInlineCell.Anchor onClick={onOpen}>
      <span className="truncate tabular-nums">{children}</span>
    </RecordTableInlineCell.Anchor>
  </RecordTableInlineCell>
);

export const TextCell = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <RecordTableInlineCell variant={muted ? 'muted' : 'default'}>
    <span className="truncate tabular-nums">{children}</span>
  </RecordTableInlineCell>
);

export const RelativeDateCell = ({ value }: { value: Date | null }) => {
  if (!value) return <RecordTableInlineCell />;

  const iso = value.toISOString();

  return (
    <RecordTableInlineCell variant="muted">
      <RelativeDateDisplay value={iso}>
        <RelativeDateDisplay.Value value={iso} />
      </RelativeDateDisplay>
    </RecordTableInlineCell>
  );
};

export const PersonCell = ({ name }: { name: string | undefined }) => {
  if (!name) return <RecordTableInlineCell />;

  return (
    <RecordTableInlineCell>
      <Avatar size="xs" aria-hidden>
        <Avatar.Fallback>{name.charAt(0).toUpperCase()}</Avatar.Fallback>
      </Avatar>
      <span className="truncate">{name}</span>
    </RecordTableInlineCell>
  );
};

export const UserCell = ({ userId }: { userId: string | null }) => {
  const { config } = useConfig();
  const user = config.users.find((one) => one.id === userId);

  return <PersonCell name={user?.email || user?.fullName || undefined} />;
};
