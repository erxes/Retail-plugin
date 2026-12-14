import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCalendar,
  IconMap2,
  IconSteeringWheel,
  IconTruck,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  DatePicker,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectBranches,
  SelectMember,
  toast,
  toIsoDay,
} from 'erxes-ui';
import { type Control, Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useZones } from '@/b2b/useB2b.tsx';
import { orpc } from '~/orpc.ts';
import { useTripsRefresh } from './useTrips.ts';
import { VehicleSelect } from './VehicleSelect.tsx';

interface TripValues {
  branchId: string;
  date: Date | null;
  zoneId: string;
  vehicleId: string;
  driverId: string;
}

const ANY = 'any';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const ZoneSelect = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => {
  const { t } = useTranslation('retail');
  const zones = useZones().data?.items ?? [];
  const picked = zones.find((zone) => zone.id === value);

  return (
    <Select
      value={value || ANY}
      onValueChange={(next) => onChange(typeof next === 'string' && next !== ANY ? next : '')}
    >
      <Select.Trigger aria-label={t('zone', 'Zone')}>
        <Select.Value>
          {picked ? `${picked.code} · ${picked.name}` : t('every-zone', 'Every zone')}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={ANY}>{t('every-zone', 'Every zone')}</Select.Item>
        {zones.map((zone) => (
          <Select.Item key={zone.id} value={zone.id}>
            {zone.code} · {zone.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const WhereRows = ({ control }: { control: Control<TripValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('warehouse', 'Warehouse')}
            icon={IconBuildingWarehouse}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-branch', 'Pick a branch')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="date"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('trip-date', 'Day')}
            icon={IconCalendar}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <DatePicker
              mode="single"
              variant="ghost"
              value={field.value ?? undefined}
              onChange={(next) => field.onChange(next instanceof Date ? next : null)}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="zoneId"
        render={({ field }) => (
          <PanelFormRow label={t('zone', 'Zone')} icon={IconMap2}>
            <ZoneSelect value={field.value} onChange={field.onChange} />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const VehicleRows = ({ control }: { control: Control<TripValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="vehicleId"
        render={({ field }) => (
          <PanelFormRow
            label={t('vehicle', 'Vehicle')}
            icon={IconTruck}
            htmlFor="trip-vehicle"
            hint={t(
              'trip-vehicle-hint',
              'Empty: fill the day’s trips by zone, the biggest orders first, opening trips on free vehicles',
            )}
          >
            <VehicleSelect
              id="trip-vehicle"
              value={field.value}
              onChange={field.onChange}
              empty={t('fill-by-zone', 'Fill by zone')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="driverId"
        render={({ field }) => (
          <PanelFormRow
            label={t('driver', 'Driver')}
            icon={IconSteeringWheel}
            hint={t('trip-driver-hint', 'Empty: the vehicle’s usual driver')}
          >
            <SelectMember.Field
              value={field.value}
              members={memberQueries}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-member', 'Pick a member')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

/**
 * A new trip: a vehicle makes one, planned for a day from a warehouse. Without a vehicle the
 * form fills that day's trips by zone instead and opens the first it filled.
 */
export const TripForm = ({
  onCreated,
  onCancel,
}: {
  onCreated: (id: string) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useTripsRefresh();

  const form = useForm<TripValues>({
    defaultValues: { branchId: '', date: null, zoneId: '', vehicleId: '', driverId: '' },
  });

  const create = useMutation(
    orpc.trips.create.mutationOptions({
      onSuccess: (trip) => {
        refresh();
        onCreated(trip.id);
      },
    }),
  );

  const autofill = useMutation(
    orpc.trips.autofill.mutationOptions({
      onSuccess: ({ items }) => {
        refresh();
        toast({
          title: t('trips-filled', { count: items.length, defaultValue: '{{count}} trips filled' }),
        });

        if (items[0]) onCreated(items[0].id);
      },
    }),
  );

  const filling = useWatch({ control: form.control, name: 'vehicleId' }) === '';
  const { error, isPending } = filling ? autofill : create;

  const save = form.handleSubmit(({ branchId, date, zoneId, vehicleId, driverId }) => {
    const day = date ? toIsoDay(date) : '';

    if (!vehicleId) autofill.mutate({ branchId, date: day, zoneId: zoneId || undefined });
    else
      create.mutate({
        branchId,
        vehicleId,
        date: day,
        zoneId: zoneId || null,
        driverId: driverId || undefined,
      });
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel}
        saving={isPending}
        saveLabel={filling ? t('fill-by-zone', 'Fill by zone') : t('add-trip', 'New trip')}
      >
        <WhereRows control={form.control} />
        <VehicleRows control={form.control} />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
