import {
  IconAward,
  IconCalendar,
  IconLabelFilled,
  IconPhone,
  IconStar,
  IconTrendingDown,
  IconTrendingUp,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  customerTitle,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import { AnchorCell, DateCell, head, NumberCell, sticky, TextCell } from '~/components/columns.tsx';
import { type Member, MEMBER_TYPE, useMembers } from './useLoyalty.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = Member & { id: string };

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Row>[] => [
  {
    id: 'name',
    header: head(IconLabelFilled, t('customer', 'Customer')),
    size: 240,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>
        {customerTitle({ ...row.original, middleName: null, primaryEmail: null })}
      </AnchorCell>
    ),
  },
  {
    id: 'phone',
    header: head(IconPhone, t('phone', 'Phone')),
    size: 160,
    cell: ({ row }) => <TextCell>{row.original.primaryPhone}</TextCell>,
  },
  {
    id: 'balance',
    header: head(IconStar, t('points', 'Points')),
    size: 120,
    cell: ({ row }) => <NumberCell value={row.original.balance} />,
  },
  {
    id: 'earned',
    header: head(IconTrendingUp, t('points-earned', 'Earned')),
    size: 120,
    cell: ({ row }) => <NumberCell value={row.original.earned} />,
  },
  {
    id: 'spent',
    header: head(IconTrendingDown, t('points-spent', 'Points spent')),
    size: 120,
    cell: ({ row }) => <NumberCell value={row.original.spent} />,
  },
  {
    id: 'lastMovedAt',
    header: head(IconCalendar, t('last-move', 'Last move')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.lastMovedAt} />,
  },
];

export const MembersPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useMembers();
  const { rows, totalCount } = rowsOf(data);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('members-points', 'Members and points'), icon: IconAward }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-members', 'All members')}>
        <ListFilter
          id="retail-loyalty-members"
          fields={[]}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_loyalty_members"
        columns={columnsOf(t, (id) => open({ contentType: MEMBER_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows.map((member) => ({ ...member, id: member.customerId }))}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('members-empty', 'No one has points yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'members-empty-hint',
                  'A customer earns points when a paid order names them; set the rate in settings.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
