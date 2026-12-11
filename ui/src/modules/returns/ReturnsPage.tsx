import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconBuildingStore,
  IconCalendar,
  IconCash,
  IconCircleDot,
  IconHash,
  IconPlus,
  IconReceipt,
  IconReceiptRefund,
  IconUser,
  IconUserCircle,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  CustomersInline,
  Empty,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useOpenRecord,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  BranchCell,
  DateCell,
  head,
  MinorMoneyCell,
  sticky,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { ReturnStatusCell, STATUS_INFO } from './status.tsx';
import {
  REFUND_METHODS,
  RETURN_STATUSES,
  RETURN_TYPE,
  type ReturnRow,
  useReturnLabels,
  useReturns,
} from './useReturns.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Open = (contentType: string, id: string) => void;

const BuyerCell = ({ row }: { row: ReturnRow }) => (
  <RecordTableInlineCell>
    {row.companyId ? (
      <CompaniesInline companyIds={[row.companyId]} contacts={contactSearchQueries} />
    ) : (
      row.customerId && (
        <CustomersInline customerIds={[row.customerId]} contacts={contactSearchQueries} />
      )
    )}
  </RecordTableInlineCell>
);

const columnsOf = (
  t: Translate,
  methods: Record<ReturnRow['refundMethod'], string>,
  open: Open,
): RecordTableColumnDef<ReturnRow>[] => [
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 150,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(RETURN_TYPE, row.original.id)}>
        {row.original.number}
      </AnchorCell>
    ),
  },
  {
    id: 'createdAt',
    header: head(IconCalendar, t('requested-on', 'Requested')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 130,
    cell: ({ row }) => <ReturnStatusCell status={row.original.status} />,
  },
  {
    id: 'order',
    header: head(IconReceipt, t('order', 'Order')),
    size: 150,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(ORDER_TYPE, row.original.orderId)}>
        {row.original.orderNumber}
      </AnchorCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 170,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'buyer',
    header: head(IconUserCircle, t('buyer', 'Buyer')),
    size: 190,
    cell: ({ row }) => <BuyerCell row={row.original} />,
  },
  {
    id: 'refundMethod',
    header: head(IconCash, t('refund-to', 'Refund to')),
    size: 150,
    cell: ({ row }) => (
      <RecordTableInlineCell>{methods[row.original.refundMethod]}</RecordTableInlineCell>
    ),
  },
  {
    id: 'amount',
    header: head(IconReceiptRefund, t('refund', 'Refund')),
    size: 140,
    cell: ({ row }) => <MinorMoneyCell value={row.original.amount} currency="MNT" />,
  },
  {
    id: 'createdBy',
    header: head(IconUser, t('created-by', 'Created by')),
    size: 190,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <MemberInline memberId={row.original.createdBy} members={memberQueries} />
      </RecordTableInlineCell>
    ),
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const { methods } = useReturnLabels();
  const branches = useUnits(unitQueries, 'branch');

  return [
    {
      path: 'subject.status',
      label: t('status', 'Status'),
      type: 'select',
      icon: IconCircleDot,
      options: RETURN_STATUSES.map((status) => ({
        value: status,
        label: t(STATUS_INFO[status].key, STATUS_INFO[status].label),
      })),
    },
    {
      path: 'subject.refundMethod',
      label: t('refund-to', 'Refund to'),
      type: 'select',
      icon: IconCash,
      options: REFUND_METHODS.map((method) => ({ value: method, label: methods[method] })),
    },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      icon: IconBuildingStore,
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.customerId', label: t('customer', 'Customer'), type: 'customer' },
    {
      path: 'subject.companyId',
      label: t('company', 'Company'),
      type: 'company',
      icon: IconBuilding,
    },
    { path: 'subject.createdBy', label: t('created-by', 'Created by'), type: 'member' },
    {
      path: 'subject.createdAt',
      label: t('requested-on', 'Requested'),
      type: 'date',
      icon: IconCalendar,
    },
    { path: 'subject.receivedAt', label: t('received-on', 'Received'), type: 'date' },
  ];
};

export const ReturnsPage = () => {
  const { t } = useTranslation('retail');
  const { methods } = useReturnLabels();
  const { open, openNew } = useOpenRecord();
  const canSell = useCan()(PERMISSIONS.orderSell);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useReturns();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canSell && (
    <Button onClick={() => openNew(RETURN_TYPE)}>
      <IconPlus />
      {t('add-return', 'New return')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('returns', 'Returns'), icon: IconReceiptRefund }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-returns', 'All returns')}>
        <ListFilter
          id="retail-returns"
          fields={useFields()}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_returns"
        columns={columnsOf(t, methods, (contentType, contentId) =>
          open({ contentType, contentId }),
        )}
        stickyColumns={sticky('number')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('returns-empty', 'No returns yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'returns-empty-hint',
                  'When a buyer brings goods back, ask for a return on their paid order: once approved and received, sellable goods go back into stock and the money goes back.',
                )}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
