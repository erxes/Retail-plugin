import {
  IconCalendarOff,
  IconCalendarPlus,
  IconCircleDot,
  IconCurrencyDollar,
  IconGift,
  IconHash,
  IconPlus,
  IconUserCircle,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CustomersInline,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  DateCell,
  head,
  MinorMoneyCell,
  StateCell,
  sticky,
} from '~/components/columns.tsx';
import { dayBefore } from '~/components/days.ts';
import { useCan } from '~/components/useCan.ts';
import { useVouchers, type Voucher, VOUCHER_TYPE } from './useLoyalty.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

/** Spent on an order, on one a till still has, or as the office left it. */
const stateOf = ({ orderId, heldBy, status }: Voucher) => {
  if (orderId) return 'spent';

  return heldBy ? 'at-till' : status;
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Voucher>[] => [
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 180,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.code}</AnchorCell>
    ),
  },
  {
    id: 'amount',
    header: head(IconCurrencyDollar, t('amount', 'Amount')),
    size: 140,
    cell: ({ row }) => <MinorMoneyCell value={row.original.amount} currency={CURRENCY} />,
  },
  {
    id: 'customer',
    header: head(IconUserCircle, t('customer', 'Customer')),
    size: 220,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.customerId && (
          <CustomersInline
            customerIds={[row.original.customerId]}
            contacts={contactSearchQueries}
          />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => <StateCell value={stateOf(row.original)} />,
  },
  {
    id: 'expiresAt',
    header: head(IconCalendarOff, t('expires', 'Expires')),
    size: 130,
    cell: ({ row }) => <DateCell value={dayBefore(row.original.expiresAt)} />,
  },
  {
    id: 'createdAt',
    header: head(IconCalendarPlus, t('given', 'Given')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: [
      { value: 'issued', label: t('issued', 'Issued') },
      { value: 'void', label: t('void', 'Void') },
    ],
  },
  { path: 'subject.customerId', label: t('customer', 'Customer'), type: 'customer' },
  { path: 'subject.amount', label: t('amount', 'Amount'), type: 'number', currency: CURRENCY },
  { path: 'subject.expiresAt', label: t('expires', 'Expires'), type: 'date' },
  { path: 'subject.createdAt', label: t('given', 'Given'), type: 'date' },
];

export const VouchersPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.loyaltyManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useVouchers();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(VOUCHER_TYPE)}>
      <IconPlus />
      {t('issue-voucher', 'Issue voucher')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('vouchers', 'Gift vouchers'), icon: IconGift }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-vouchers', 'All vouchers')}>
        <ListFilter
          id="retail-vouchers"
          fields={fieldsOf(t)}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_vouchers"
        columns={columnsOf(t, (id) => open({ contentType: VOUCHER_TYPE, contentId: id }))}
        stickyColumns={sticky('code')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('vouchers-empty', 'No gift vouchers yet')}</Empty.Title>
              <Empty.Description>
                {t('vouchers-empty-hint', 'Amounts paid in advance that one order spends.')}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
