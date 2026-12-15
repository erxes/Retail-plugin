import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArrowsExchange,
  IconBuilding,
  IconCalendar,
  IconCalendarDue,
  IconCash,
  IconNotes,
  IconReceipt2,
  IconUser,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  CompaniesInline,
  Empty,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useFormat,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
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
import {
  CREDIT_ACCOUNT_TYPE,
  CREDIT_REASONS,
  type CreditMove,
  REPAYMENT_METHODS,
  useCreditLabels,
  useCreditMoves,
} from './useCredit.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Labels = ReturnType<typeof useCreditLabels>;

const WhenCell = ({ move, onOpen }: { move: CreditMove; onOpen: () => void }) => (
  <AnchorCell onOpen={onOpen}>{useFormat().dateTime(move.occurredAt)}</AnchorCell>
);

const columnsOf = (
  t: Translate,
  labels: Labels,
  open: (companyId: string) => void,
): RecordTableColumnDef<CreditMove>[] => [
  {
    id: 'occurredAt',
    header: head(IconCalendar, t('when', 'When')),
    size: 170,
    cell: ({ row }) => <WhenCell move={row.original} onOpen={() => open(row.original.companyId)} />,
  },
  {
    id: 'company',
    header: head(IconBuilding, t('company', 'Company')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <CompaniesInline companyIds={[row.original.companyId]} contacts={contactSearchQueries} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'reason',
    header: head(IconArrowsExchange, t('kind', 'Kind')),
    size: 150,
    cell: ({ row }) => <TextCell>{labels.reasons[row.original.reason]}</TextCell>,
  },
  {
    id: 'amount',
    header: head(IconReceipt2, t('amount', 'Amount')),
    size: 140,
    cell: ({ row }) => <MinorMoneyCell value={row.original.amount} currency={CURRENCY} />,
  },
  {
    id: 'dueAt',
    header: head(IconCalendarDue, t('due', 'Due')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.dueAt} />,
  },
  {
    id: 'method',
    header: head(IconCash, t('paid-by', 'Paid by')),
    size: 130,
    cell: ({ row }) => (
      <TextCell muted>{row.original.method && labels.methods[row.original.method]}</TextCell>
    ),
  },
  {
    id: 'note',
    header: head(IconNotes, t('note', 'Note')),
    size: 220,
    cell: ({ row }) => <TextCell muted>{row.original.note}</TextCell>,
  },
  {
    id: 'createdBy',
    header: head(IconUser, t('recorded-by', 'Recorded by')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <MemberInline memberId={row.original.createdBy} members={memberQueries} />
      </RecordTableInlineCell>
    ),
  },
];

const useFields = (labels: Labels): TListFilterField[] => {
  const { t } = useTranslation('retail');

  return [
    {
      path: 'subject.reason',
      label: t('kind', 'Kind'),
      type: 'select',
      icon: IconArrowsExchange,
      options: CREDIT_REASONS.map((reason) => ({ value: reason, label: labels.reasons[reason] })),
    },
    {
      path: 'subject.method',
      label: t('paid-by', 'Paid by'),
      type: 'select',
      icon: IconCash,
      options: REPAYMENT_METHODS.map((method) => ({
        value: method,
        label: labels.methods[method],
      })),
    },
    { path: 'subject.companyId', label: t('company', 'Company'), type: 'company' },
    { path: 'subject.amount', label: t('amount', 'Amount'), type: 'number', currency: CURRENCY },
    { path: 'subject.dueAt', label: t('due', 'Due'), type: 'date', icon: IconCalendarDue },
    { path: 'subject.occurredAt', label: t('when', 'When'), type: 'date' },
    { path: 'subject.createdBy', label: t('recorded-by', 'Recorded by'), type: 'member' },
  ];
};

export const MovesPage = () => {
  const { t } = useTranslation('retail');
  const labels = useCreditLabels();
  const { open } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useCreditMoves();
  const { rows, totalCount } = rowsOf(data);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('credit-moves', 'Credit moves'), icon: IconArrowsExchange }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-moves', 'All moves')}>
        <ListFilter
          id="retail-credit-moves"
          fields={useFields(labels)}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_credit_moves"
        columns={columnsOf(t, labels, (companyId) =>
          open({ contentType: CREDIT_ACCOUNT_TYPE, contentId: companyId }),
        )}
        stickyColumns={sticky('occurredAt')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('credit-moves-empty', 'Nothing on credit yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'credit-moves-empty-hint',
                  'A paid order with a credit part, a repayment or an adjustment shows here.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
