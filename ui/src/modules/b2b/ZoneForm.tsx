import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconHash,
  IconLicense,
  IconMap2,
  IconSteeringWheel,
  IconTruck,
  IconUserStar,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Input, PanelFormLayout, PanelFormRow, SelectBranches, SelectMember } from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import type { Zone } from './useB2b.tsx';
import { useB2bRefresh } from './useB2bSteps.ts';

interface ZoneValues {
  code: string;
  name: string;
  branchId: string;
  vehicle: string;
  plate: string;
  managerId: string;
  driverId: string;
}

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const NameRows = ({ control }: { control: Control<ZoneValues> }) => {
  const { t } = useTranslation('retail');

  const text = (name: 'code' | 'name', label: string, icon: typeof IconHash) => (
    <Controller
      control={control}
      name={name}
      rules={{ validate: (value) => value.trim() !== '' }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={label}
          icon={icon}
          required
          htmlFor={`zone-${name}`}
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Input id={`zone-${name}`} {...field} />
        </PanelFormRow>
      )}
    />
  );

  return (
    <>
      {text('code', t('zone-code', 'Code'), IconHash)}
      {text('name', t('name', 'Name'), IconMap2)}
    </>
  );
};

const DeliveryRows = ({ control }: { control: Control<ZoneValues> }) => {
  const { t } = useTranslation('retail');

  const member = (name: 'managerId' | 'driverId', label: string, icon: typeof IconHash) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <PanelFormRow label={label} icon={icon}>
          <SelectMember.Field
            value={field.value}
            members={memberQueries}
            onValueChange={(value) => field.onChange(pickedId(value))}
            placeholder={t('pick-member', 'Pick a member')}
          />
        </PanelFormRow>
      )}
    />
  );

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('warehouse', 'Warehouse')}
            icon={IconBuildingWarehouse}
            hint={t('zone-warehouse-hint', 'The branch the zone’s deliveries leave from')}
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
      <PanelFormRow label={t('vehicle', 'Vehicle')} icon={IconTruck} htmlFor="zone-vehicle">
        <Controller
          control={control}
          name="vehicle"
          render={({ field }) => <Input id="zone-vehicle" {...field} />}
        />
      </PanelFormRow>
      <PanelFormRow label={t('plate', 'Plate')} icon={IconLicense} htmlFor="zone-plate">
        <Controller
          control={control}
          name="plate"
          render={({ field }) => <Input id="zone-plate" {...field} />}
        />
      </PanelFormRow>
      {member('managerId', t('zone-manager', 'Manager'), IconUserStar)}
      {member('driverId', t('driver', 'Driver'), IconSteeringWheel)}
    </>
  );
};

export const ZoneForm = ({
  zone,
  before,
  onSaved,
  onCancel,
}: {
  zone?: Zone;
  before?: ReactNode;
  onSaved?: (zone: Zone) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useB2bRefresh();

  const form = useForm<ZoneValues>({
    defaultValues: {
      code: zone?.code ?? '',
      name: zone?.name ?? '',
      branchId: zone?.branchId ?? '',
      vehicle: zone?.vehicle ?? '',
      plate: zone?.plate ?? '',
      managerId: zone?.managerId ?? '',
      driverId: zone?.driverId ?? '',
    },
  });

  const onSuccess = (saved: Zone) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.zones.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.zones.update.mutationOptions({ onSuccess }));
  const { error, isPending } = zone ? update : create;

  const save = form.handleSubmit(({ branchId, managerId, driverId, ...values }) => {
    const fields = {
      ...values,
      branchId: branchId || null,
      managerId: managerId || null,
      driverId: driverId || null,
    };

    if (zone) update.mutate({ id: zone.id, ...fields });
    else create.mutate(fields);
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={zone ? t('save', 'Save') : t('add-zone', 'Add zone')}
      >
        {before}
        <NameRows control={form.control} />
        <DeliveryRows control={form.control} />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
