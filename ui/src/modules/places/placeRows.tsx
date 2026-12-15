import { memberQueries } from '@erxes/core-contract/client';
import {
  IconCashRegister,
  IconMapPin,
  IconMap2,
  IconTruck,
  IconUser,
  IconWorld,
} from '@tabler/icons-react';
import { Input, PanelFormRow, Select, SelectMember, Switch } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { AIMAGS, type Aimag, useAimagName } from '@/regions/useRegions.ts';
import { type Place, usePlaces } from './usePlaces.ts';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

export const Errors = ({ error }: { error: Error | null }) =>
  error && (
    <p role="alert" className="text-xs text-destructive">
      {error.message}
    </p>
  );

/** Every place form's values: opening a place, adding a gate, a place's settings. */
export interface PlaceValues {
  kind: 'warehouse' | 'store';
  name: string;
  code: string;
  gates: string[];
  keeperId: string;
  /** Opening it: its POS opens with it. */
  withPos: boolean;
  portalEnabled: boolean;
  sourceBranchId: string;
  aimag: Aimag | '';
  address: string;
}

export const valuesOf = (place?: Place): PlaceValues => ({
  kind: place?.kind === 'store' ? 'store' : 'warehouse',
  name: '',
  code: '',
  gates: [],
  keeperId: place?.keeperId ?? '',
  withPos: false,
  portalEnabled: place?.portalEnabled ?? false,
  sourceBranchId: place?.sourceBranchId ?? '',
  aimag: place?.aimag ?? '',
  address: place?.address ?? '',
});

/** Where a warehouse or store stands: its aimag, then the soum, street or landmark. */
export const LocationRows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();

  return (
    <>
      <Controller
        control={control}
        name="aimag"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('aimag', 'Aimag')}
            icon={IconMap2}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Select
              value={field.value}
              onValueChange={(next) => field.onChange(AIMAGS.find((aimag) => aimag === next) ?? '')}
            >
              <Select.Trigger aria-label={t('aimag', 'Aimag')}>
                <Select.Value placeholder={t('pick-aimag', 'Pick an aimag')}>
                  {field.value ? nameOf(field.value) : undefined}
                </Select.Value>
              </Select.Trigger>
              <Select.Content>
                {AIMAGS.map((aimag) => (
                  <Select.Item key={aimag} value={aimag}>
                    {nameOf(aimag)}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </PanelFormRow>
        )}
      />
      <PanelFormRow
        label={t('address', 'Address')}
        icon={IconMapPin}
        htmlFor="place-address"
        hint={t('address-hint', 'Soum, street or landmark')}
      >
        <Controller
          control={control}
          name="address"
          render={({ field }) => <Input id="place-address" {...field} />}
        />
      </PanelFormRow>
    </>
  );
};

const SwitchRow = ({
  control,
  name,
  label,
  icon,
}: {
  control: Control<PlaceValues>;
  name: 'withPos' | 'portalEnabled';
  label: string;
  icon: typeof IconCashRegister;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <PanelFormRow label={label} icon={icon} htmlFor={`place-${name}`}>
        <Switch
          id={`place-${name}`}
          checked={field.value}
          onCheckedChange={(checked) => field.onChange(checked)}
        />
      </PanelFormRow>
    )}
  />
);

/**
 * What a store or warehouse runs: the shop portal and the warehouse it gets goods from, and, as
 * it opens, its tills; later its Tills tab sets them up.
 */
export const SellingRows = ({
  control,
  branchId,
  opening = false,
}: {
  control: Control<PlaceValues>;
  branchId?: string;
  opening?: boolean;
}) => {
  const { t } = useTranslation('retail');

  const warehouses = (usePlaces().data?.items ?? []).filter(
    (place) => place.kind === 'warehouse' && place.branchId !== branchId,
  );

  return (
    <>
      {opening && (
        <SwitchRow
          control={control}
          name="withPos"
          label={t('with-tills', 'With tills')}
          icon={IconCashRegister}
        />
      )}
      <SwitchRow
        control={control}
        name="portalEnabled"
        label={t('shop-portal', 'Shop portal')}
        icon={IconWorld}
      />
      <Controller
        control={control}
        name="sourceBranchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('gets-goods-from', 'Gets goods from')}
            icon={IconTruck}
            hint={t('gets-goods-from-hint', 'The warehouse its transfers ask')}
          >
            <Select
              value={field.value}
              onValueChange={(next) => field.onChange(typeof next === 'string' ? next : '')}
            >
              <Select.Trigger aria-label={t('gets-goods-from', 'Gets goods from')}>
                <Select.Value placeholder={t('pick-warehouse', 'Pick a warehouse')}>
                  {warehouses.find((place) => place.branchId === field.value)?.name}
                </Select.Value>
              </Select.Trigger>
              <Select.Content>
                {warehouses.map((place) => (
                  <Select.Item key={place.branchId} value={place.branchId}>
                    {place.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </PanelFormRow>
        )}
      />
    </>
  );
};

export const KeeperRow = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="keeperId"
      render={({ field }) => (
        <PanelFormRow label={t('keeper', 'Keeper')} icon={IconUser}>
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
};
