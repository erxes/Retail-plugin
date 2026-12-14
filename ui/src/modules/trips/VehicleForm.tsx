import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCircleCheck,
  IconLicense,
  IconSteeringWheel,
  IconTruck,
  IconWeight,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  SelectBranches,
  SelectMember,
  Switch,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { type Vehicle, useVehiclesRefresh } from './useVehicles.ts';

/** A vehicle as the form edits it: its capacity and driver as their fields hold them. */
type VehicleValues = Pick<Vehicle, 'plate' | 'name' | 'branchId' | 'active'> & {
  capacityKg: string;
  driverId: string;
};

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const NameRows = ({ control }: { control: Control<VehicleValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="plate"
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('plate', 'Plate')}
            icon={IconLicense}
            required
            htmlFor="vehicle-plate"
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Input id="vehicle-plate" placeholder="УНА 12-34" {...field} />
          </PanelFormRow>
        )}
      />
      <PanelFormRow label={t('vehicle-model', 'Model')} icon={IconTruck} htmlFor="vehicle-name">
        <Controller
          control={control}
          name="name"
          render={({ field }) => <Input id="vehicle-name" placeholder="Портер" {...field} />}
        />
      </PanelFormRow>
      <Controller
        control={control}
        name="capacityKg"
        rules={{ validate: (value) => Number(value) >= 1 }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('capacity-kg', 'Capacity, kg')}
            icon={IconWeight}
            required
            htmlFor="vehicle-capacity"
            hint={t('capacity-hint', 'What it carries: a trip past it is flagged on the board')}
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Input
              id="vehicle-capacity"
              type="number"
              min={1}
              step={1}
              className="text-right"
              {...field}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const HomeRows = ({ control }: { control: Control<VehicleValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('home-warehouse', 'Home warehouse')}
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
        name="driverId"
        render={({ field }) => (
          <PanelFormRow
            label={t('driver', 'Driver')}
            icon={IconSteeringWheel}
            hint={t('vehicle-driver-hint', 'Its usual driver drives the trips it makes')}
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
      <Controller
        control={control}
        name="active"
        render={({ field }) => (
          <PanelFormRow
            label={t('in-use', 'In use')}
            icon={IconCircleCheck}
            htmlFor="vehicle-active"
            hint={t('in-use-hint', 'A vehicle out of use makes no new trips')}
          >
            <Switch
              id="vehicle-active"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked)}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

/** A delivery vehicle: its plate, model, capacity, home warehouse and usual driver. */
export const VehicleForm = ({
  vehicle,
  before,
  onSaved,
  onCancel,
}: {
  vehicle?: Vehicle;
  before?: ReactNode;
  onSaved?: (vehicle: Vehicle) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useVehiclesRefresh();

  const form = useForm<VehicleValues>({
    defaultValues: {
      plate: vehicle?.plate ?? '',
      name: vehicle?.name ?? '',
      capacityKg: vehicle ? String(vehicle.capacityKg) : '',
      driverId: vehicle?.driverId ?? '',
      branchId: vehicle?.branchId ?? '',
      active: vehicle?.active ?? true,
    },
  });

  const onSuccess = (saved: Vehicle) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.vehicles.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.vehicles.update.mutationOptions({ onSuccess }));
  const { error, isPending } = vehicle ? update : create;

  const save = form.handleSubmit(({ capacityKg, driverId, ...values }) => {
    const fields = { ...values, capacityKg: Number(capacityKg), driverId: driverId || null };

    if (vehicle) update.mutate({ id: vehicle.id, ...fields });
    else create.mutate(fields);
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={vehicle ? t('save', 'Save') : t('add-vehicle', 'Add vehicle')}
      >
        {before}
        <NameRows control={form.control} />
        <HomeRows control={form.control} />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
