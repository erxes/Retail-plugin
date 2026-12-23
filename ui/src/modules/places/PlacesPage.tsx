import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArrowUpRight,
  IconBuildingWarehouse,
  IconCashRegister,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconLabelFilled,
  IconPackages,
  IconPlus,
  IconSitemap,
  IconTruck,
  IconUser,
  IconUsersGroup,
  IconWorld,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  DisplayMenu,
  Empty,
  ListFilter,
  listFilterQuery,
  MemberInline,
  PageContainer,
  PageHeader,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  RecordTableTree,
  useListDisplay,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { createSerializer } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { BranchCell, head, moreColumn, RowMenu, sticky, TextCell } from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { usePosList } from '@/pos/usePos.ts';
import { GATE_TYPE, KIND_INFO, type Place, PLACE_TYPE, usePlaces } from './usePlaces.ts';
import { LoadError } from '~/components/LoadError.tsx';
import { PlacesMap } from './PlacesMap.tsx';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = Place & { id: string; order: string; hasChildren: boolean };

const pad = (index: number) => String(index + 1).padStart(3, '0');

/** Warehouses and stores in their order; a warehouse's gates are on its panel. */
const treeOf = (places: Place[]): Row[] =>
  places
    .filter((place) => place.kind !== 'gate')
    .map((top, index) => ({
      ...top,
      id: top.branchId,
      order: `${pad(index)}/`,
      hasChildren: false,
    }));

const filterUrl = createSerializer(listFilterQuery);

const balancesOf = (branchId: string) =>
  filterUrl(paths.balances, {
    advanced: { match: 'all', rules: [{ path: 'subject.branchId', op: 'eq', value: branchId }] },
  });

const PlaceMenu = ({ row }: { row: Row }) => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();
  const { open, openNew } = useOpenRecord();
  const manages = useCan()(PERMISSIONS.placeManage);
  const warehouse = row.kind === 'warehouse';

  return (
    <RowMenu
      actions={[
        {
          value: 'open',
          icon: IconArrowUpRight,
          label: t('open', 'Open'),
          onSelect: () => open({ contentType: PLACE_TYPE, contentId: row.branchId }),
        },
        warehouse && {
          value: 'products',
          icon: IconCategory,
          label: t('place-products', 'Place products'),
          onSelect: () => void navigate(paths.placement(row.branchId)),
        },
        warehouse &&
          manages && {
            value: 'gate',
            icon: IconDoorEnter,
            label: t('add-gate', 'Add a gate'),
            onSelect: () => openNew(GATE_TYPE, { warehouseBranchId: row.branchId }),
          },
        {
          value: 'stock',
          icon: IconPackages,
          label: t('see-stock', 'See stock'),
          onSelect: () => void navigate(balancesOf(row.branchId)),
        },
      ]}
    />
  );
};

/** Whether the place has its POS, and its hub is set up. */
const TillsCell = ({ branchId }: { branchId: string }) => {
  const { t } = useTranslation('retail');
  const pos = usePosList().data?.items.find((one) => one.branchId === branchId);

  if (!pos) return <TextCell>{''}</TextCell>;

  return (
    <TextCell muted={!pos.hasToken}>
      {pos.hasToken ? t('yes', 'Yes') : t('hub-not-set-up', 'Not set up')}
    </TextCell>
  );
};

const YesCell = ({ value }: { value: boolean }) => {
  const { t } = useTranslation('retail');

  return <TextCell>{value ? t('yes', 'Yes') : ''}</TextCell>;
};

const columnsOf = (t: Translate, open: (row: Row) => void): RecordTableColumnDef<Row>[] => [
  moreColumn<Row>(PlaceMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 280,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <RecordTableTree.Trigger
          order={row.original.order}
          name={row.original.branchId}
          hasChildren={row.original.hasChildren}
        >
          <RecordTableInlineCell.Anchor onClick={() => open(row.original)}>
            {row.original.name}
          </RecordTableInlineCell.Anchor>
        </RecordTableTree.Trigger>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'kind',
    header: head(IconBuildingWarehouse, t('kind', 'Kind')),
    size: 140,
    cell: ({ row }) => {
      const { icon: KindIcon, key, label } = KIND_INFO[row.original.kind];

      return (
        <RecordTableInlineCell>
          <KindIcon className="size-4 text-muted-foreground" />
          {t(key, label)}
        </RecordTableInlineCell>
      );
    },
  },
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 110,
    cell: ({ row }) => <TextCell muted>{row.original.code}</TextCell>,
  },
  {
    id: 'department',
    header: head(IconUsersGroup, t('department', 'Department')),
    size: 180,
    cell: ({ row }) => (
      <TextCell muted={!row.original.departmentName}>{row.original.departmentName ?? '—'}</TextCell>
    ),
  },
  {
    id: 'keeper',
    header: head(IconUser, t('general-keeper', 'Keeper of the general list')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.keeperId && (
          <MemberInline memberId={row.original.keeperId} members={memberQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'pos',
    header: head(IconCashRegister, t('tills', 'Tills')),
    size: 90,
    cell: ({ row }) => <TillsCell branchId={row.original.branchId} />,
  },
  {
    id: 'portal',
    header: head(IconWorld, t('shop-portal', 'Shop portal')),
    size: 120,
    cell: ({ row }) => <YesCell value={row.original.portalEnabled} />,
  },
  {
    id: 'source',
    header: head(IconTruck, t('gets-goods-from', 'Gets goods from')),
    size: 200,
    cell: ({ row }) => <BranchCell id={row.original.sourceBranchId} />,
  },
];

const PlacesTable = ({ rows }: { rows: Row[] }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <RecordTableTree id="retail-places" ordered length={rows.length}>
      <RecordTable.Provider
        columns={columnsOf(t, (row) => open({ contentType: PLACE_TYPE, contentId: row.branchId }))}
        data={rows}
        stickyColumns={sticky('name')}
        className="m-3"
        tableId="retail_places"
      >
        <RecordTable>
          <RecordTable.Header />
          <RecordTable.Body>
            <RecordTable.RowList Row={RecordTableTree.Row} />
          </RecordTable.Body>
        </RecordTable>
      </RecordTable.Provider>
    </RecordTableTree>
  );
};

/** The places page's displays: the structure drawn as a map, or the table. */
const PLACES_DISPLAY = 'retail-places';

export const PlacesPage = () => {
  const { t } = useTranslation('retail');
  const { openNew } = useOpenRecord();
  const { search } = useListFilterParams();
  const { data, isPending, error } = usePlaces();
  const manages = useCan()(PERMISSIONS.placeManage);
  const needle = search?.toLowerCase();

  const displays = [
    { key: 'map', label: t('places-structure', 'Structure'), icon: IconSitemap },
    'table',
  ] as const;

  const [display] = useListDisplay(PLACES_DISPLAY, displays);

  const rows = treeOf(data?.items ?? []).filter(
    (row) =>
      !needle ||
      row.name.toLowerCase().includes(needle) ||
      row.code?.toLowerCase().includes(needle),
  );

  const add = manages && (
    <Button onClick={() => openNew(PLACE_TYPE, { kind: 'warehouse' })}>
      <IconPlus />
      {t('open-warehouse', 'Open a warehouse')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('places', 'Warehouses and stores'), icon: IconBuildingWarehouse }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-places', 'All places')}>
        <ListFilter
          id="retail-places"
          fields={[]}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
        >
          <DisplayMenu list={PLACES_DISPLAY} displays={displays} />
        </ListFilter>
      </ViewBar>
      {error && <LoadError error={error} className="m-3" />}
      {!error && display === 'map' && rows.length > 0 && <PlacesMap />}
      {!error && display !== 'map' && <PlacesTable rows={rows} />}
      {!isPending && !error && rows.length === 0 && (
        <Empty>
          <Empty.Header>
            <Empty.Title>{t('places-empty', 'No warehouses or stores yet')}</Empty.Title>
            <Empty.Description>
              {t(
                'places-empty-hint',
                'Open a warehouse or store at a branch and the department whose stock it keeps; a warehouse’s gates are retail’s own.',
              )}
            </Empty.Description>
          </Empty.Header>
          {add}
        </Empty>
      )}
    </PageContainer>
  );
};
