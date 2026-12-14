import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCalendarEvent,
  IconHash,
  IconMap2,
  IconPlus,
  IconSteeringWheel,
  IconTrash,
  IconTruck,
  IconUserStar,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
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
import {
  AnchorCell,
  BranchCell,
  head,
  moreColumn,
  RowMenu,
  sticky,
  TextCell,
  useEditAction,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { useVehicle, vehicleLabel } from '@/trips/useVehicles.ts';
import { useCan } from '~/components/useCan.ts';
import { useWeekdayNames, type Zone, ZONE_TYPE, useZones } from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const ZoneMenu = ({ row }: { row: Zone }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const { open } = useOpenRecord();
  const steps = useB2bSteps();
  const manage = can(PERMISSIONS.b2bManage);

  const edit = useEditAction(manage, () => open({ contentType: ZONE_TYPE, contentId: row.id }));

  return (
    <RowMenu
      actions={[
        edit,
        manage &&
          row.storesTotal === 0 && {
            value: 'delete',
            icon: IconTrash,
            label: t('delete', 'Delete'),
            onSelect: () => steps.removeZone(row.id),
            destructive: true,
          },
      ]}
    />
  );
};

const DaysCell = ({ days }: { days: number[] }) => <TextCell>{useWeekdayNames()(days)}</TextCell>;

const VehicleCell = ({ id }: { id: string | null }) => {
  const vehicle = useVehicle(id ?? '').data;

  return <TextCell>{vehicle ? vehicleLabel(vehicle) : ''}</TextCell>;
};

const MemberCell = ({ id }: { id: string | null }) => (
  <RecordTableInlineCell>
    {id && <MemberInline memberId={id} members={memberQueries} />}
  </RecordTableInlineCell>
);

const columnsOf = (t: Translate, open: (zone: Zone) => void): RecordTableColumnDef<Zone>[] => [
  moreColumn<Zone>(ZoneMenu),
  {
    id: 'code',
    header: head(IconHash, t('zone-code', 'Code')),
    size: 120,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original)}>{row.original.code}</AnchorCell>
    ),
  },
  {
    id: 'name',
    header: head(IconMap2, t('name', 'Name')),
    size: 220,
    cell: ({ row }) => <TextCell>{row.original.name}</TextCell>,
  },
  {
    id: 'deliveryDays',
    header: head(IconCalendarEvent, t('delivery-days', 'Delivery days')),
    size: 180,
    cell: ({ row }) => <DaysCell days={row.original.deliveryDays} />,
  },
  {
    id: 'stores',
    header: head(IconBuildingStore, t('stores', 'Stores')),
    size: 110,
    cell: ({ row }) => (
      <RecordTableInlineCell className="justify-end">
        <span className="tabular-nums">
          {row.original.storesActive} / {row.original.storesTotal}
        </span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'branchId',
    header: head(IconBuildingWarehouse, t('warehouse', 'Warehouse')),
    size: 180,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'vehicle',
    header: head(IconTruck, t('vehicle', 'Vehicle')),
    size: 200,
    cell: ({ row }) => <VehicleCell id={row.original.vehicleId} />,
  },
  {
    id: 'managerId',
    header: head(IconUserStar, t('zone-manager', 'Manager')),
    size: 190,
    cell: ({ row }) => <MemberCell id={row.original.managerId} />,
  },
  {
    id: 'driverId',
    header: head(IconSteeringWheel, t('driver', 'Driver')),
    size: 190,
    cell: ({ row }) => <MemberCell id={row.original.driverId} />,
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const { units } = useUnits(unitQueries, 'branch');

  return [
    {
      path: 'subject.branchId',
      label: t('warehouse', 'Warehouse'),
      type: 'select',
      icon: IconBuildingWarehouse,
      options: units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.managerId', label: t('zone-manager', 'Manager'), type: 'member' },
    { path: 'subject.driverId', label: t('driver', 'Driver'), type: 'member' },
  ];
};

export const ZonesPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error } = useZones(true);
  const list = data?.items ?? [];

  const add = (
    <Button onClick={() => openNew(ZONE_TYPE)}>
      <IconPlus />
      {t('add-zone', 'Add zone')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('zones', 'Distribution zones'), icon: IconMap2 }]} />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={ZONE_TYPE} allLabel={t('all-zones', 'All zones')}>
        <ListFilter
          id="retail-zones"
          recordType={ZONE_TYPE}
          fields={useFields()}
          members={memberQueries}
          totalCount={isPending ? undefined : list.length}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_zones"
        columns={columnsOf(t, (zone) => open({ contentType: ZONE_TYPE, contentId: zone.id }))}
        stickyColumns={sticky('code')}
        rows={list}
        loading={isPending}
        error={error}
        hasNextPage={false}
        fetchNextPage={() => undefined}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('zones-empty', 'No zones yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'zones-empty-hint',
                  'Add the zones Gem delivers to, each with its warehouse, usual vehicle and driver.',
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
