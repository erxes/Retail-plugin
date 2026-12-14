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
  IconSteeringWheel,
  IconTrash,
  IconTruck,
  IconTruckLoading,
  IconWeight,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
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
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { AddOrders } from './AddOrders.tsx';
import { TripForm } from './TripForm.tsx';
import { LoadMeter, TripStatusBadge } from './TripParts.tsx';
import { TripStops } from './TripStops.tsx';
import { ADD_TAB, type Trip, useTrip } from './useTrips.ts';
import { useTripSteps } from './useTripSteps.ts';
import { vehicleLabel } from './useVehicles.ts';

export const TripNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <TripForm onCreated={onCreated} onCancel={onCancel} />
);

export const TripTitle = ({ contentId }: TRecordSlotProps) => {
  const trip = useTrip(contentId);

  if (trip.isPending) return <Skeleton className="h-4 w-32" />;

  if (!trip.data) return <span className="truncate">{trip.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{trip.data.number}</span>
      <TripStatusBadge status={trip.data.status} />
    </span>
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
      view: (
        <p role="alert" className="p-3 text-xs text-destructive">
          {trip.error.message}
        </p>
      ),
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

export const TripActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const trip = useTrip(contentId).data;
  const steps = useTripSteps();
  const panel = useRecordPanel();
  const can = useCan();
  const plans = can(PERMISSIONS.tripManage);

  if (!trip) return null;

  const planned = plans && trip.status === 'planned';
  const drives = plans || can(PERMISSIONS.tripDrive);

  return (
    <>
      {planned && (
        <Button size="sm" variant="secondary" onClick={() => panel?.setTab(ADD_TAB)}>
          <IconPlus />
          {t('add-orders', 'Add orders')}
        </Button>
      )}
      {planned && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.load(trip.id)}>
          <IconTruckLoading />
          {t('load-trip', 'Load')}
        </Button>
      )}
      {drives && trip.status === 'loaded' && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.finish(trip.id)}>
          <IconFlag />
          {t('finish-trip', 'Finish')}
        </Button>
      )}
      {planned && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.remove(trip.id)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
