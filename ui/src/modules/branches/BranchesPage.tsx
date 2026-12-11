import type { Unit } from '@erxes/core-contract';
import { memberQueries, orpc } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconHash,
  IconLabelFilled,
  IconMapPin,
  IconPackages,
  IconPhone,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Empty,
  ListFilter,
  listFilterQuery,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useListFilterParams,
  ViewBar,
} from 'erxes-ui';
import { createSerializer } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  head,
  moreColumn,
  NumberCell,
  RowMenu,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { paths } from '~/layout/paths.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Branch = Omit<Unit, 'createdAt' | 'updatedAt'>;

const filterUrl = createSerializer(listFilterQuery);

const balancesOf = (branchId: string) =>
  filterUrl(paths.balances, {
    advanced: { match: 'all', rules: [{ path: 'subject.branchId', op: 'eq', value: branchId }] },
  });

const BranchMenu = ({ row }: { row: Branch }) => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();

  return (
    <RowMenu
      actions={[
        {
          value: 'stock',
          icon: IconPackages,
          label: t('see-stock', 'See stock'),
          onSelect: () => void navigate(balancesOf(row.id)),
        },
      ]}
    />
  );
};

const columnsOf = (t: Translate, see: (id: string) => void): RecordTableColumnDef<Branch>[] => [
  moreColumn<Branch>(BranchMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 240,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => see(row.original.id)}>{row.original.name}</AnchorCell>
    ),
  },
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 120,
    cell: ({ row }) => <TextCell>{row.original.code}</TextCell>,
  },
  {
    id: 'address',
    header: head(IconMapPin, t('address', 'Address')),
    size: 260,
    cell: ({ row }) => <TextCell muted>{row.original.address}</TextCell>,
  },
  {
    id: 'phone',
    header: head(IconPhone, t('phone', 'Phone')),
    size: 150,
    cell: ({ row }) => <TextCell>{row.original.phone}</TextCell>,
  },
  {
    id: 'supervisor',
    header: head(IconUser, t('supervisor', 'Supervisor')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.supervisorId && (
          <MemberInline memberId={row.original.supervisorId} members={memberQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'members',
    header: head(IconUsers, t('staff', 'Staff')),
    size: 100,
    cell: ({ row }) => <NumberCell value={row.original.memberIds.length} />,
  },
];

export const BranchesPage = () => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();
  const { search } = useListFilterParams();

  const { data, isPending, error } = useQuery(
    orpc.units.list.queryOptions({ input: { kind: 'branch' }, staleTime: 60_000 }),
  );

  const needle = search?.toLowerCase();

  const rows = (data?.data ?? [])
    .filter(
      (unit) =>
        !needle ||
        unit.name.toLowerCase().includes(needle) ||
        unit.code?.toLowerCase().includes(needle),
    )
    .toSorted((a, b) => a.path.localeCompare(b.path));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('branches', 'Branches and warehouses'), icon: IconBuildingWarehouse },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-branches', 'All branches')}>
        <ListFilter
          id="retail-branches"
          fields={[]}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_branches"
        columns={columnsOf(t, (id) => void navigate(balancesOf(id)))}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={false}
        fetchNextPage={() => undefined}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('branches-empty', 'No branches yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'branches-empty-hint',
                  'Stores and warehouses come from Settings › Structure; stock is kept per branch.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
