import { memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCalendar,
  IconCircleDot,
  IconHash,
  IconMap2,
  IconMapPin,
  IconPackages,
  IconPlus,
  IconSteeringWheel,
  IconTruck,
  IconTruckDelivery,
  IconWeight,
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
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useZones } from '@/b2b/useB2b.tsx';
import { usePlaces } from '@/places/usePlaces.ts';
import {
  AnchorCell,
  BranchCell,
  DateCell,
  head,
  NumberCell,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { useCan } from '~/components/useCan.ts';
import { LoadMeter, TripStatusBadge } from './TripParts.tsx';
import { TRIP_STATUS_INFO, TRIP_STATUSES, TRIP_TYPE, type TripRow, useTrips } from './useTrips.ts';
import { useVehicles, vehicleLabel } from './useVehicles.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const ZoneCell = ({ id }: { id: string | null }) => {
  const zone = (useZones().data?.items ?? []).find((one) => one.id === id);

  return <TextCell>{zone ? `${zone.code} · ${zone.name}` : ''}</TextCell>;
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<TripRow>[] => [
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 140,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.number}</AnchorCell>
    ),
  },
  {
    id: 'date',
    header: head(IconCalendar, t('trip-date', 'Day')),
    size: 120,
    cell: ({ row }) => <DateCell value={row.original.date} />,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <TripStatusBadge status={row.original.status} />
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
    size: 180,
    cell: ({ row }) => (
      <TextCell>
        {vehicleLabel({ plate: row.original.plate, name: row.original.vehicleName })}
      </TextCell>
    ),
  },
  {
    id: 'driverId',
    header: head(IconSteeringWheel, t('driver', 'Driver')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.driverId && (
          <MemberInline memberId={row.original.driverId} members={memberQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
];

/** Where a trip goes and how full it is. */
const loadColumnsOf = (t: Translate): RecordTableColumnDef<TripRow>[] => [
  {
    id: 'zoneId',
    header: head(IconMap2, t('zone', 'Zone')),
    size: 160,
    cell: ({ row }) => <ZoneCell id={row.original.zoneId} />,
  },
  {
    id: 'stops',
    header: head(IconMapPin, t('stops-ready', 'Stops ready')),
    size: 120,
    cell: ({ row }) => (
      <RecordTableInlineCell className="justify-end">
        <span className="tabular-nums">
          {row.original.readyCount} / {row.original.stopsCount}
        </span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'load',
    header: head(IconWeight, t('load', 'Load')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <LoadMeter trip={row.original} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'packages',
    header: head(IconPackages, t('packages', 'Packages')),
    size: 110,
    cell: ({ row }) => <NumberCell value={row.original.packages} />,
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const places = usePlaces().data?.items ?? [];
  const vehicles = useVehicles().data?.items ?? [];
  const zones = useZones().data?.items ?? [];

  return [
    { path: 'subject.date', label: t('trip-date', 'Day'), type: 'date', icon: IconCalendar },
    {
      path: 'subject.branchId',
      label: t('warehouse', 'Warehouse'),
      type: 'select',
      icon: IconBuildingWarehouse,
      options: places
        .filter((place) => place.kind !== 'gate')
        .map((place) => ({ value: place.branchId, label: place.name })),
    },
    {
      path: 'subject.status',
      label: t('status', 'Status'),
      type: 'select',
      icon: IconCircleDot,
      options: TRIP_STATUSES.map((status) => ({
        value: status,
        label: t(TRIP_STATUS_INFO[status].key, TRIP_STATUS_INFO[status].label),
      })),
    },
    {
      path: 'subject.vehicleId',
      label: t('vehicle', 'Vehicle'),
      type: 'select',
      icon: IconTruck,
      options: vehicles.map((vehicle) => ({ value: vehicle.id, label: vehicleLabel(vehicle) })),
    },
    {
      path: 'subject.zoneId',
      label: t('zone', 'Zone'),
      type: 'select',
      icon: IconMap2,
      options: zones.map((zone) => ({ value: zone.id, label: `${zone.code} · ${zone.name}` })),
    },
    { path: 'subject.driverId', label: t('driver', 'Driver'), type: 'member' },
  ];
};

export const TripsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useTrips();
  const plans = useCan()(PERMISSIONS.tripManage);
  const rows = data?.pages.flatMap((page) => page.items) ?? [];

  const add = plans && (
    <Button onClick={() => openNew(TRIP_TYPE)}>
      <IconPlus />
      {t('add-trip', 'New trip')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('trips', 'Delivery trips'), icon: IconTruckDelivery }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={TRIP_TYPE} allLabel={t('all-trips', 'All trips')}>
        <ListFilter
          id="retail-trips"
          recordType={TRIP_TYPE}
          fields={useFields()}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
          totalCapped={hasNextPage}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_trips"
        columns={[
          ...columnsOf(t, (id) => open({ contentType: TRIP_TYPE, contentId: id })),
          ...loadColumnsOf(t),
        ]}
        stickyColumns={sticky('number')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('trips-empty', 'No trips yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'trips-empty-hint',
                  'Plan a day’s trips from a warehouse: put accepted orders on a vehicle, or fill trips by zone, then load them.',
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
