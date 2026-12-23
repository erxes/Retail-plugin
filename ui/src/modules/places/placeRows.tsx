import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconCashRegister,
  IconMapPin,
  IconMap2,
  IconTruck,
  IconUser,
  IconUsersGroup,
  IconWorld,
} from '@tabler/icons-react';
import { Input, PanelFormRow, Select, SelectDepartments, SelectMember, Switch } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { AIMAGS, type Aimag, useAimagName } from '@/regions/useRegions.ts';
import { type Place, usePlaces } from './usePlaces.ts';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

/** Every place form's values: opening a place, and a place's settings. */
export interface PlaceValues {
  kind: 'warehouse' | 'store';
  /** A branch core has, picked; empty makes a new one named `name`. */
  branchId: string;
  name: string;
  code: string;
  /** A department core has, picked; empty makes a new one named `departmentName`. */
  departmentId: string;
  departmentName: string;
  gates: string[];
  keeperId: string;
  /** Opening it: its POS opens with it. */
  withPos: boolean;
  portalEnabled: boolean;
  sourceBranchId: string;
  aimag: Aimag | '';
  address: string;
  paymentTypes: { type: string; title: string }[];
}

export const valuesOf = (place?: Place): PlaceValues => ({
  kind: place?.kind === 'store' ? 'store' : 'warehouse',
  branchId: '',
  name: '',
  code: '',
  departmentId: place?.departmentId ?? '',
  departmentName: '',
  gates: [],
  keeperId: place?.keeperId ?? '',
  withPos: false,
  portalEnabled: place?.portalEnabled ?? false,
  sourceBranchId: place?.sourceBranchId ?? '',
  aimag: place?.aimag ?? '',
  address: place?.address ?? '',
  paymentTypes: place?.paymentTypes ?? [],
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

/** The department whose stock the place keeps: one core has; opening, a new one by name. */
export const DepartmentRow = ({
  control,
  opening = false,
}: {
  control: Control<PlaceValues>;
  opening?: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="departmentId"
      render={({ field }) => (
        <PanelFormRow
          label={t('department', 'Department')}
          icon={IconUsersGroup}
          required
          hint={
            opening
              ? t(
                  'department-open-hint',
                  'The department whose stock it keeps: pick one core has, or name a new one below',
                )
              : t(
                  'department-hint',
                  'The department whose stock it keeps; it changes once the place is empty',
                )
          }
        >
          <SelectDepartments.Field
            units={unitQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(pickedId(value))}
            placeholder={t('pick-department', 'Pick a department')}
          />
        </PanelFormRow>
      )}
    />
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
 * What a store or warehouse runs: the shop portal and the warehouse it asks goods from first, and,
 * as it opens, its tills; later its Tills tab sets them up.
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
            hint={t(
              'gets-goods-from-hint',
              'The warehouse it asks first; a request may name another',
            )}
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

/** Who picks the general list: the goods at no gate, or all of a warehouse without gates. */
export const KeeperRow = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="keeperId"
      render={({ field }) => (
        <PanelFormRow
          label={t('general-keeper', 'Keeper of the general list')}
          icon={IconUser}
          hint={t('general-keeper-hint', 'Picks the goods at no gate')}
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
  );
};
