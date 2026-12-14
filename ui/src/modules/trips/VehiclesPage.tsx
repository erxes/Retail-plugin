import { memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCircleCheck,
  IconLicense,
  IconPlus,
  IconSteeringWheel,
  IconTruck,
  IconWeight,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Badge,
  Button,
  Empty,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import {
  AnchorCell,
  BranchCell,
  head,
  moreColumn,
  NumberCell,
  RowMenu,
  sticky,
  TextCell,
  useEditAction,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { SettingsNav } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { type Vehicle, VEHICLE_TYPE, useVehicles } from './useVehicles.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const VehicleMenu = ({ row }: { row: Vehicle }) => {
  const { open } = useOpenRecord();

  const edit = useEditAction(useCan()(PERMISSIONS.tripManage), () =>
    open({ contentType: VEHICLE_TYPE, contentId: row.id }),
  );

  return <RowMenu actions={[edit]} />;
};

const InUseCell = ({ active }: { active: boolean }) => {
  const { t } = useTranslation('retail');

  return (
    <RecordTableInlineCell>
      <Badge variant={active ? 'success' : 'muted'}>
        {active ? t('in-use', 'In use') : t('out-of-use', 'Out of use')}
      </Badge>
    </RecordTableInlineCell>
  );
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Vehicle>[] => [
  moreColumn<Vehicle>(VehicleMenu),
  {
    id: 'plate',
    header: head(IconLicense, t('plate', 'Plate')),
    size: 140,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.plate}</AnchorCell>
    ),
  },
  {
    id: 'name',
    header: head(IconTruck, t('vehicle-model', 'Model')),
    size: 160,
    cell: ({ row }) => <TextCell>{row.original.name}</TextCell>,
  },
  {
    id: 'capacityKg',
    header: head(IconWeight, t('capacity-kg', 'Capacity, kg')),
    size: 130,
    cell: ({ row }) => <NumberCell value={row.original.capacityKg} />,
  },
  {
    id: 'branchId',
    header: head(IconBuildingWarehouse, t('home-warehouse', 'Home warehouse')),
    size: 200,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'driverId',
    header: head(IconSteeringWheel, t('driver', 'Driver')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.driverId && (
          <MemberInline memberId={row.original.driverId} members={memberQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'active',
    header: head(IconCircleCheck, t('in-use', 'In use')),
    size: 120,
    cell: ({ row }) => <InUseCell active={row.original.active} />,
  },
];

/** The delivery fleet: a settings list, each vehicle opening in the side panel. */
export const VehiclesPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const { search } = useListFilterParams();
  const { data, isPending, error } = useVehicles();
  const manages = useCan()(PERMISSIONS.tripManage);
  const needle = search?.toLowerCase();

  const rows = (data?.items ?? []).filter(
    (vehicle) =>
      !needle ||
      vehicle.plate.toLowerCase().includes(needle) ||
      vehicle.name.toLowerCase().includes(needle),
  );

  const add = manages && (
    <Button onClick={() => openNew(VEHICLE_TYPE)}>
      <IconPlus />
      {t('add-vehicle', 'Add vehicle')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('vehicles', 'Vehicles'), icon: IconTruck }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <SettingsNav />
          {add}
        </PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-vehicles', 'All vehicles')}>
        <ListFilter
          id="retail-vehicles"
          fields={[]}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_vehicles"
        columns={columnsOf(t, (id) => open({ contentType: VEHICLE_TYPE, contentId: id }))}
        stickyColumns={sticky('plate')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={false}
        fetchNextPage={() => undefined}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('vehicles-empty', 'No vehicles yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'vehicles-empty-hint',
                  'Add the trucks that deliver: their plate, what they carry and their usual driver.',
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
