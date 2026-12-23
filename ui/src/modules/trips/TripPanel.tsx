import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCalendar,
  IconCircleDot,
  IconClock,
  IconFlag,
  IconMap2,
  IconPackages,
  IconPlus,
  IconPrinter,
  IconSteeringWheel,
  IconTruck,
  IconTruckLoading,
  IconWeight,
} from '@tabler/icons-react';
import {
  BranchesInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useRecordPanel,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useZones } from '@/b2b/useB2b.tsx';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { type PanelAction, PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { AddOrders } from './AddOrders.tsx';
import { TripForm } from './TripForm.tsx';
import { LoadMeter, TripStatusBadge } from './TripParts.tsx';
import { TripStops } from './TripStops.tsx';
import { ADD_TAB, type Trip, useTrip } from './useTrips.ts';
import { useTripSteps } from './useTripSteps.ts';
import { vehicleLabel } from './useVehicles.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const TripNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <TripForm onCreated={onCreated} onCancel={onCancel} />
);

export const TripTitle = ({ contentId }: TRecordSlotProps) => {
  const trip = useTrip(contentId);

  if (trip.isPending) return <Skeleton className="h-4 w-32" />;

  if (!trip.data) return trip.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={trip.data.number}>
      <TripStatusBadge status={trip.data.status} />
    </RecordTitle>
  );
};

const Value = ({ children }: { children: ReactNode }) => (
  <span className="flex min-w-0 flex-1 items-center gap-2 px-2 text-xs">{children}</span>
);

const TripFacts = ({ trip }: { trip: Trip }) => {
  const { t } = useTranslation('retail');
  const { date, dateTime, number } = useFormat();
  const zone = (useZones().data?.items ?? []).find((one) => one.id === trip.zoneId);

  return (
    <PanelSection title={t('trip', 'Trip')}>
      <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
        <Value>
          <TripStatusBadge status={trip.status} />
        </Value>
      </PanelField>
      <PanelField icon={IconBuildingWarehouse} label={t('warehouse', 'Warehouse')}>
        <Value>
          <BranchesInline units={unitQueries} branchIds={[trip.branchId]} />
        </Value>
      </PanelField>
      <PanelField icon={IconCalendar} label={t('trip-date', 'Day')}>
        <Value>{date(trip.date)}</Value>
      </PanelField>
      <PanelField icon={IconTruck} label={t('vehicle', 'Vehicle')}>
        <Value>{vehicleLabel({ plate: trip.plate, name: trip.vehicleName })}</Value>
      </PanelField>
      <PanelField icon={IconSteeringWheel} label={t('driver', 'Driver')}>
        <Value>
          {trip.driverId && <MemberInline memberId={trip.driverId} members={memberQueries} />}
        </Value>
      </PanelField>
      {zone && (
        <PanelField icon={IconMap2} label={t('zone', 'Zone')}>
          <Value>
            {zone.code} · {zone.name}
          </Value>
        </PanelField>
      )}
      <PanelField icon={IconWeight} label={t('load', 'Load')}>
        <Value>
          <LoadMeter trip={trip} />
        </Value>
      </PanelField>
      <PanelField icon={IconPackages} label={t('packages', 'Packages')}>
        <Value>
          {t('packages-ready', {
            packages: number(trip.packages),
            ready: trip.readyCount,
            stops: trip.stopsCount,
            defaultValue: '{{packages}} · {{ready}} of {{stops}} stops ready',
          })}
        </Value>
      </PanelField>
      {trip.loadedAt && (
        <PanelField icon={IconClock} label={t('loaded-at', 'Loaded')}>
          <Value>{dateTime(trip.loadedAt)}</Value>
        </PanelField>
      )}
      {trip.doneAt && (
        <PanelField icon={IconFlag} label={t('finished-at', 'Finished')}>
          <Value>{dateTime(trip.doneAt)}</Value>
        </PanelField>
      )}
    </PanelSection>
  );
};

const useLoadedTrip = (contentId: string) => {
  const trip = useTrip(contentId);

  if (trip.isPending) return { view: <Spinner area="lg" /> };

  if (trip.isError)
    return {
      view: <LoadError error={trip.error} className="p-3" />,
    };

  return { trip: trip.data };
};

export const TripDetail = ({ contentId }: TRecordSlotProps) => {
  const { trip, view } = useLoadedTrip(contentId);

  if (!trip) return view;

  return (
    <DetailScroll>
      <TripFacts trip={trip} />
      <TripStops trip={trip} />
    </DetailScroll>
  );
};

export const TripAddOrders = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { trip, view } = useLoadedTrip(contentId);
  const plans = useCan()(PERMISSIONS.tripManage);

  if (!trip) return view;

  if (!plans || trip.status !== 'planned')
    return (
      <DetailScroll>
        <p className="p-3 text-xs text-muted-foreground">
          {t('trip-not-planned', 'Orders go on a trip while it is planned.')}
        </p>
      </DetailScroll>
    );

  return <AddOrders trip={trip} />;
};

/** What the member can do with the trip as it stands, its next step first. */
const useTripActions = (trip: Trip): (PanelAction | false)[] => {
  const { t } = useTranslation('retail');
  const steps = useTripSteps();
  const panel = useRecordPanel();
  const { remove } = useRecordActions();
  const can = useCan();
  const plans = can(PERMISSIONS.tripManage);
  const planned = plans && trip.status === 'planned';
  const empty = trip.stops.length === 0;
  const disabled = steps.pending;

  const add = {
    value: 'add',
    label: t('add-orders', 'Add orders'),
    icon: IconPlus,
    onSelect: () => panel?.setTab(ADD_TAB),
  };

  return [
    planned && empty && { ...add, tone: 'next' },
    planned &&
      !empty && {
        value: 'load',
        label: t('load-trip', 'Load'),
        icon: IconTruckLoading,
        tone: 'next',
        disabled,
        onSelect: () => steps.load(trip.id),
      },
    trip.status === 'loaded' &&
      (plans || can(PERMISSIONS.tripDrive)) && {
        value: 'finish',
        label: t('finish-trip', 'Finish'),
        icon: IconFlag,
        tone: 'next',
        disabled,
        onSelect: () => steps.finish(trip.id),
      },
    planned && !empty && add,
    !empty && {
      value: 'print',
      label: t('loading-list', 'Loading list'),
      icon: IconPrinter,
      onSelect: () => window.open(paths.printTrip(trip.id), '_blank', 'noopener'),
    },
    planned && remove(() => steps.remove(trip.id), disabled),
  ];
};

const LoadedTripActions = ({ trip }: { trip: Trip }) => (
  <PanelActions actions={useTripActions(trip)} />
);

export const TripActions = ({ contentId }: TRecordSlotProps) => {
  const trip = useTrip(contentId).data;

  return trip ? <LoadedTripActions trip={trip} /> : null;
};
