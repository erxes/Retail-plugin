import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconCalendar,
  IconCategory,
  IconCheck,
  IconCircleDot,
  IconFileInvoice,
  IconHash,
  IconNote,
  IconPlus,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Badge,
  BranchesInline,
  Button,
  Empty,
  DisplayMenu,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useListDisplay,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import {
  AnchorCell,
  DateCell,
  head,
  moreColumn,
  RowMenu,
  sticky,
  TextCell,
  useEditAction,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import { KIND_INFO, STOCK_KINDS } from './kinds.ts';
import { useDocumentSteps } from './useDocumentSteps.ts';
import { STOCK_DOCUMENT_TYPE, type StockDocument, useStockDocuments } from './useStockDocuments.ts';
import { StockDocumentsBoard, STOCK_DOCUMENTS_DISPLAY } from './StockDocumentsBoard.tsx';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = Omit<StockDocument, 'lines'>;

const KindCell = ({ document }: { document: Row }) => {
  const { t } = useTranslation('retail');
  const { icon: KindIcon, key, label } = KIND_INFO[document.kind];

  return (
    <RecordTableInlineCell>
      <KindIcon className="size-4 text-muted-foreground" />
      {t(key, label)}
    </RecordTableInlineCell>
  );
};

export const StatusBadge = ({ status }: { status: Row['status'] }) => {
  const { t } = useTranslation('retail');

  return status === 'posted' ? (
    <Badge variant="success">{t('status-posted', 'Posted')}</Badge>
  ) : (
    <Badge variant="secondary">{t('status-draft', 'Draft')}</Badge>
  );
};

type Open = (document: Row) => void;

const DocumentMenu = ({ row }: { row: Row }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const { open } = useOpenRecord();
  const steps = useDocumentSteps();
  const draft = row.status === 'draft';

  const edit = useEditAction(draft && can(PERMISSIONS.stockManage), () =>
    open({ contentType: STOCK_DOCUMENT_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
        draft &&
          can(PERMISSIONS.stockPost) && {
            value: 'post',
            icon: IconCheck,
            label: t('post', 'Post'),
            onSelect: () => steps.post(row.id),
          },
        draft &&
          can(PERMISSIONS.stockManage) && {
            value: 'delete',
            icon: IconTrash,
            label: t('delete', 'Delete'),
            onSelect: () => steps.remove(row.id),
            destructive: true,
          },
      ]}
    />
  );
};

const columnsOf = (t: Translate, open: Open): RecordTableColumnDef<Row>[] => [
  moreColumn<Row>(DocumentMenu),
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 150,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original)}>{row.original.number}</AnchorCell>
    ),
  },
  {
    id: 'kind',
    header: head(IconCategory, t('kind', 'Kind')),
    size: 170,
    cell: ({ row }) => <KindCell document={row.original} />,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <StatusBadge status={row.original.status} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 240,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <BranchesInline
          units={unitQueries}
          branchIds={[row.original.branchId, row.original.toBranchId ?? ''].filter(Boolean)}
        />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'documentDate',
    header: head(IconCalendar, t('date', 'Date')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.documentDate} />,
  },
  {
    id: 'note',
    header: head(IconNote, t('note', 'Note')),
    size: 260,
    cell: ({ row }) => <TextCell muted>{row.original.note}</TextCell>,
  },
  {
    id: 'createdBy',
    header: head(IconUser, t('created-by', 'Created by')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <MemberInline memberId={row.original.createdBy} members={memberQueries} />
      </RecordTableInlineCell>
    ),
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.kind',
    label: t('kind', 'Kind'),
    type: 'select',
    options: STOCK_KINDS.map((kind) => ({
      value: kind,
      label: t(KIND_INFO[kind].key, KIND_INFO[kind].label),
    })),
  },
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: [
      { value: 'draft', label: t('status-draft', 'Draft') },
      { value: 'posted', label: t('status-posted', 'Posted') },
    ],
  },
  { path: 'subject.documentDate', label: t('date', 'Date'), type: 'date' },
  { path: 'subject.createdBy', label: t('created-by', 'Created by'), type: 'member' },
];

const TABLE_ID = 'retail_stock_documents';

export const StockDocumentsPage = () => {
  const { t } = useTranslation('retail');
  const [display] = useListDisplay(STOCK_DOCUMENTS_DISPLAY);
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useStockDocuments();
  const manages = useCan()(PERMISSIONS.stockManage);
  const list = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('stock-documents', 'Stock documents'), icon: IconFileInvoice }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          {manages && (
            <Button onClick={() => openNew(STOCK_DOCUMENT_TYPE)}>
              <IconPlus />
              {t('add-document', 'New document')}
            </Button>
          )}
        </PageHeader.End>
      </PageHeader>
      <ViewBar recordType={STOCK_DOCUMENT_TYPE} allLabel={t('all-documents', 'All documents')}>
        <ListFilter
          id="retail-stock-documents"
          recordType={STOCK_DOCUMENT_TYPE}
          fields={fieldsOf(t)}
          members={memberQueries}
          totalCount={isPending ? undefined : list.length}
          totalCapped={hasNextPage}
        >
          <DisplayMenu list={STOCK_DOCUMENTS_DISPLAY} />
        </ListFilter>
      </ViewBar>
      {display === 'board' ? (
        <StockDocumentsBoard />
      ) : (
        <CursorTable
          tableId={TABLE_ID}
          columns={columnsOf(t, (document) =>
            open({ contentType: STOCK_DOCUMENT_TYPE, contentId: document.id }),
          )}
          stickyColumns={sticky('number')}
          rows={list}
          loading={isPending}
          error={error}
          hasNextPage={hasNextPage}
          fetchNextPage={() => void fetchNextPage()}
          empty={
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('documents-empty', 'No stock documents yet')}</Empty.Title>
                <Empty.Description>
                  {t(
                    'documents-empty-hint',
                    'Receipts, issues, transfers, write-offs and counts change stock once posted.',
                  )}
                </Empty.Description>
              </Empty.Header>
              {manages && (
                <Button onClick={() => openNew(STOCK_DOCUMENT_TYPE)}>
                  <IconPlus />
                  {t('add-document', 'New document')}
                </Button>
              )}
            </Empty>
          }
        />
      )}
    </PageContainer>
  );
};
