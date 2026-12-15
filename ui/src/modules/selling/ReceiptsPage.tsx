import type { InferClientOutputs } from '@orpc/client';
import {
  IconCalendar,
  IconCircleDot,
  IconFileInvoice,
  IconHash,
  IconPercentage,
  IconPrinter,
  IconReceipt,
  IconReceipt2,
  IconSend,
  IconTicket,
  IconTransfer,
  IconUserCircle,
} from '@tabler/icons-react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  printHtml,
  type RecordTableColumnDef,
  type TListFilterField,
  toast,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';
import { PERMISSIONS } from '@retail/api/permissions';
import { nextCursor, rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  DateCell,
  head,
  MinorMoneyCell,
  moreColumn,
  RowMenu,
  StateCell,
  stateOptions,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { ORDER_TYPE } from './useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Receipt = InferClientOutputs<Client>['receipts']['list']['data'][number];

const STATUSES: Receipt['status'][] = ['pending', 'success', 'failed', 'cancelled'];

const offsetOf = (cursor: string | undefined) =>
  cursor === undefined ? undefined : Number(cursor);

const useReceipts = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.receipts.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor: offsetOf(cursor), search, filter }),
      initialPageParam: undefined,
      getNextPageParam: nextCursor,
    }),
  );
};

const fail = (error: Error) => toast({ title: error.message, variant: 'destructive' });

const ReceiptMenu = ({ row }: { row: Receipt }) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const canSell = useCan()(PERMISSIONS.orderSell);

  const resend = useMutation(
    orpc.receipts.resend.mutationOptions({
      onSuccess: (receipt) => {
        void queryClient.invalidateQueries({ queryKey: orpc.receipts.key() });

        if (receipt.status === 'failed') fail(new Error(receipt.error ?? ''));
      },
      onError: fail,
    }),
  );

  const print = useMutation({
    mutationFn: () =>
      queryClient.query(orpc.receipts.print.queryOptions({ input: { id: row.id } })),
    onSuccess: ({ html }) => printHtml(html),
    onError: fail,
  });

  return (
    <RowMenu
      actions={[
        row.status === 'success' &&
          row.kind === 'put' &&
          !row.inactiveAt && {
            value: 'print',
            icon: IconPrinter,
            label: t('print', 'Print'),
            onSelect: () => print.mutate(),
          },
        canSell &&
          (row.status === 'failed' || row.status === 'pending') && {
            value: 'resend',
            icon: IconSend,
            label: t('receipt-resend', 'Send again'),
            onSelect: () => resend.mutate({ id: row.id }),
          },
      ]}
    />
  );
};

const taxColumns = (t: Translate): RecordTableColumnDef<Receipt>[] => [
  {
    id: 'vat',
    header: head(IconPercentage, t('vat', 'VAT')),
    size: 120,
    cell: ({ row }) => <MinorMoneyCell value={row.original.totalVat} currency={CURRENCY} />,
  },
  {
    id: 'lottery',
    header: head(IconTicket, t('lottery', 'Lottery')),
    size: 140,
    cell: ({ row }) => <TextCell>{row.original.lottery ?? ''}</TextCell>,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => (
      <StateCell value={row.original.inactiveAt ? 'inactive' : row.original.status} />
    ),
  },
  {
    id: 'error',
    header: head(IconCircleDot, t('error', 'Error')),
    size: 260,
    cell: ({ row }) => <TextCell muted>{row.original.error ?? ''}</TextCell>,
  },
];

const columnsOf = (
  t: Translate,
  openOrder: (id: string) => void,
): RecordTableColumnDef<Receipt>[] => [
  moreColumn(ReceiptMenu),
  {
    id: 'bill',
    header: head(IconHash, t('bill-id', 'Bill id')),
    size: 260,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => openOrder(row.original.referenceId)}>
        {row.original.billId ?? row.original.number}
      </AnchorCell>
    ),
  },
  {
    id: 'createdAt',
    header: head(IconCalendar, t('date', 'Date')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
  {
    id: 'kind',
    header: head(IconTransfer, t('kind', 'Kind')),
    size: 120,
    cell: ({ row }) => (
      <TextCell muted>
        {row.original.kind === 'return' ? t('return', 'Return') : t('sale', 'Sale')}
      </TextCell>
    ),
  },
  {
    id: 'order',
    header: head(IconReceipt, t('order', 'Order')),
    size: 150,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => openOrder(row.original.referenceId)}>
        {row.original.number}
      </AnchorCell>
    ),
  },
  {
    id: 'buyer',
    header: head(IconUserCircle, t('buyer', 'Buyer')),
    size: 200,
    cell: ({ row }) => (
      <TextCell muted={!row.original.customerName}>
        {row.original.customerName ?? row.original.customerTin ?? t('person', 'Person')}
      </TextCell>
    ),
  },
  {
    id: 'amount',
    header: head(IconReceipt2, t('amount', 'Amount')),
    size: 140,
    cell: ({ row }) => <MinorMoneyCell value={row.original.totalAmount} currency={CURRENCY} />,
  },
  ...taxColumns(t),
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    icon: IconCircleDot,
    options: stateOptions(t, STATUSES),
  },
  {
    path: 'subject.kind',
    label: t('kind', 'Kind'),
    type: 'select',
    icon: IconTransfer,
    options: [
      { value: 'put', label: t('sale', 'Sale') },
      { value: 'return', label: t('return', 'Return') },
    ],
  },
  {
    path: 'subject.buyerType',
    label: t('bill-type', 'Receipt for'),
    type: 'select',
    icon: IconUserCircle,
    options: [
      { value: 'B2C_RECEIPT', label: t('person', 'Person') },
      { value: 'B2B_RECEIPT', label: t('company', 'Company') },
    ],
  },
  { path: 'subject.customerName', label: t('buyer', 'Buyer'), type: 'text', icon: IconUserCircle },
  {
    path: 'subject.totalAmount',
    label: t('amount', 'Amount'),
    type: 'number',
    currency: CURRENCY,
    icon: IconReceipt2,
  },
  { path: 'subject.createdAt', label: t('date', 'Date'), type: 'date', icon: IconCalendar },
];

export const ReceiptsPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useReceipts();
  const { rows, totalCount } = rowsOf(data);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('receipts', 'eBarimt receipts'), icon: IconFileInvoice }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-receipts', 'All receipts')}>
        <ListFilter
          id="retail-receipts"
          fields={fieldsOf(t)}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_receipts"
        columns={columnsOf(t, (contentId) => open({ contentType: ORDER_TYPE, contentId }))}
        stickyColumns={sticky('bill')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('receipts-empty', 'No receipts yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'receipts-empty-hint',
                  'Once eBarimt is on in Settings, every paid order gets its tax receipt here, and a return takes it back.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
