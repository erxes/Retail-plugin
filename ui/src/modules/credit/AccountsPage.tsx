import {
  IconAlertTriangle,
  IconBuilding,
  IconCalendar,
  IconCalendarDollar,
  IconCash,
  IconCircleDot,
  IconCreditCard,
  IconHash,
  IconWallet,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  type TListFilterField,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CREDIT_DAYS, STORE_STATUS_INFO, STORE_STATUSES, useTermsText } from '@/b2b/useB2b.tsx';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  DateCell,
  head,
  MinorMoneyCell,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { CREDIT_ACCOUNT_TYPE, type CreditAccount, useCreditAccounts } from './useCredit.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = CreditAccount & { id: string };

const TermsCell = ({ days }: { days: number }) => <TextCell muted>{useTermsText()(days)}</TextCell>;

const money = (
  id: 'balance' | 'overdue' | 'available' | 'creditLimit',
  header: () => ReactNode,
): RecordTableColumnDef<Row> => ({
  id,
  header,
  size: 140,
  cell: ({ row }) => <MinorMoneyCell value={row.original[id]} currency={CURRENCY} />,
});

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Row>[] => [
  {
    id: 'name',
    header: head(IconBuilding, t('company', 'Company')),
    size: 240,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.primaryName}</AnchorCell>
    ),
  },
  {
    id: 'registerNumber',
    header: head(IconHash, t('register-number', 'Register number')),
    size: 140,
    cell: ({ row }) => <TextCell muted>{row.original.registerNumber}</TextCell>,
  },
  money('balance', head(IconWallet, t('owed', 'Owed'))),
  money('overdue', head(IconAlertTriangle, t('overdue', 'Overdue'))),
  money('available', head(IconCreditCard, t('available-credit', 'Available'))),
  money('creditLimit', head(IconCash, t('credit-limit', 'Credit limit'))),
  {
    id: 'creditDays',
    header: head(IconCalendarDollar, t('terms', 'Terms')),
    size: 110,
    cell: ({ row }) => <TermsCell days={row.original.creditDays} />,
  },
  {
    id: 'lastMovedAt',
    header: head(IconCalendar, t('last-move', 'Last move')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.lastMovedAt} />,
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const terms = useTermsText();

  return [
    { path: 'subject.balance', label: t('owed', 'Owed'), type: 'number', currency: CURRENCY },
    {
      path: 'subject.overdue',
      label: t('overdue', 'Overdue'),
      type: 'number',
      currency: CURRENCY,
      icon: IconAlertTriangle,
    },
    {
      path: 'subject.creditLimit',
      label: t('credit-limit', 'Credit limit'),
      type: 'number',
      currency: CURRENCY,
      icon: IconCash,
    },
    {
      path: 'subject.creditDays',
      label: t('terms', 'Terms'),
      type: 'select',
      icon: IconCalendarDollar,
      options: CREDIT_DAYS.map((days) => ({ value: String(days), label: terms(days) })),
    },
    {
      path: 'subject.storeStatus',
      label: t('store-status', 'Store status'),
      type: 'select',
      icon: IconCircleDot,
      options: STORE_STATUSES.map((status) => ({
        value: status,
        label: t(STORE_STATUS_INFO[status].key, STORE_STATUS_INFO[status].label),
      })),
    },
  ];
};

export const AccountsPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useCreditAccounts();
  const { rows, totalCount } = rowsOf(data);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('receivables', 'Receivables'), icon: IconWallet }]} />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-accounts', 'All accounts')}>
        <ListFilter
          id="retail-credit-accounts"
          fields={useFields()}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_credit_accounts"
        columns={columnsOf(t, (id) => open({ contentType: CREDIT_ACCOUNT_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows.map((account) => ({ ...account, id: account.companyId }))}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('receivables-empty', 'No company buys on credit yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'receivables-empty-hint',
                  'Approve a B2B store with a credit limit; what it buys on credit shows here.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
