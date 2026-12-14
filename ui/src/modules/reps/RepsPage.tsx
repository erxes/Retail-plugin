import { memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconMap2,
  IconPlus,
  IconTag,
  IconTarget,
  IconUser,
  IconUserStar,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  Empty,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useZones } from '@/b2b/useB2b.tsx';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { BranchCell, head, MinorMoneyCell, sticky, TextCell } from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { useCan } from '~/components/useCan.ts';
import { type Rep, REP_TYPE, useReps } from './useReps.ts';

type Row = Rep;

const ZonesCell = ({ ids }: { ids: string[] }) => {
  const { t } = useTranslation('retail');
  const zones = useZones().data?.items ?? [];

  return (
    <TextCell muted={ids.length === 0}>
      {ids.length === 0
        ? t('every-zone', 'Every zone')
        : zones
            .filter((zone) => ids.includes(zone.id))
            .map((zone) => zone.code)
            .join(', ')}
    </TextCell>
  );
};

const columnsOf = (
  t: ReturnType<typeof useTranslation<'retail'>>['t'],
  open: (userId: string) => void,
): RecordTableColumnDef<Row>[] => [
  {
    id: 'member',
    header: head(IconUser, t('member', 'Member')),
    size: 240,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <RecordTableInlineCell.Anchor onClick={() => open(row.original.userId)}>
          <MemberInline memberId={row.original.userId} members={memberQueries} />
        </RecordTableInlineCell.Anchor>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingWarehouse, t('sells-from', 'Sells from')),
    size: 200,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'zones',
    header: head(IconMap2, t('zones', 'Distribution zones')),
    size: 200,
    cell: ({ row }) => <ZonesCell ids={row.original.zoneIds} />,
  },
  {
    id: 'brands',
    header: head(IconTag, t('brands', 'Brands')),
    size: 220,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.supplierIds.length > 0 ? (
          <CompaniesInline companyIds={row.original.supplierIds} contacts={contactSearchQueries} />
        ) : (
          <span className="text-muted-foreground">{t('own-rep', 'Own rep')}</span>
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'target',
    header: head(IconTarget, t('monthly-target', 'Monthly target')),
    size: 160,
    cell: ({ row }) => <MinorMoneyCell value={row.original.monthlyTarget} currency="MNT" />,
  },
];

export const RepsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error } = useReps();
  const manages = useCan()(PERMISSIONS.b2bManage);
  const rows = data?.items ?? [];

  const add = manages && (
    <Button onClick={() => openNew(REP_TYPE)}>
      <IconPlus />
      {t('add-rep', 'Add a rep')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('reps', 'Sales reps'), icon: IconUserStar }]} />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-reps', 'All reps')}>
        <ListFilter
          id="retail-reps"
          fields={[]}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_reps"
        columns={columnsOf(t, (userId) => open({ contentType: REP_TYPE, contentId: userId }))}
        stickyColumns={sticky('member')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={false}
        fetchNextPage={() => undefined}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('reps-empty', 'No sales reps yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'reps-empty-hint',
                  'Make a member a rep: the place they sell from, their zones, and for a brand rep its suppliers.',
                )}
              </Empty.Description>
            </Empty.Header>
            {add}
          </Empty>
        }
      />
    </PageContainer>
  );
};
