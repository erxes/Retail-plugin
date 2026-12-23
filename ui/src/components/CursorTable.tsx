import { Empty, RecordTable, type RecordTableColumnDef, useListFilterParams } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError } from '~/components/LoadError.tsx';

export const CursorTable = <T extends { id: string }>({
  tableId,
  columns,
  stickyColumns,
  rows,
  loading,
  error,
  hasNextPage,
  fetchNextPage,
  empty,
  children,
}: {
  tableId: string;
  columns: RecordTableColumnDef<T>[];
  stickyColumns: string[];
  rows: T[];
  loading: boolean;
  error: Error | null;
  hasNextPage: boolean;
  fetchNextPage: () => void;
  empty: ReactNode;
  /** Inside the table's provider: a bar acting on the selected rows. */
  children?: ReactNode;
}) => {
  const { t } = useTranslation('retail');
  const { filter, search } = useListFilterParams();

  if (error) return <LoadError error={error} className="m-3" />;

  return (
    <RecordTable.Provider
      columns={columns}
      data={rows}
      stickyColumns={stickyColumns}
      className="relative m-3"
      tableId={tableId}
    >
      <RecordTable.CursorProvider dataLength={rows.length} hasNextPage={hasNextPage}>
        <RecordTable>
          <RecordTable.Header />
          <RecordTable.Body>
            {loading ? <RecordTable.RowSkeleton rows={8} /> : <RecordTable.RowList />}
            <RecordTable.CursorForwardSkeleton handleFetchMore={fetchNextPage} />
          </RecordTable.Body>
        </RecordTable>
      </RecordTable.CursorProvider>
      {children}
      {!loading && rows.length === 0 && (
        <div className="absolute inset-x-0 top-1/4">
          {filter || search ? (
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('no-matches', 'Nothing matches these filters')}</Empty.Title>
              </Empty.Header>
            </Empty>
          ) : (
            empty
          )}
        </div>
      )}
    </RecordTable.Provider>
  );
};
