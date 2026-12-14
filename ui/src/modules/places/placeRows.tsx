import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import { IconCashRegister, IconTruck, IconUser, IconWorld } from '@tabler/icons-react';
import { PanelFormRow, SelectBranches, SelectMember, Switch } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { Place } from './usePlaces.ts';

export const pickedId = (value: string | string[] | null | undefined) =>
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
  branchId: string;
  name: string;
  code: string;
  gates: string[];
  keeperId: string;
  posEnabled: boolean;
  portalEnabled: boolean;
  sourceBranchId: string;
}

export const valuesOf = (place?: Place): PlaceValues => ({
  kind: place?.kind === 'store' ? 'store' : 'warehouse',
  branchId: '',
  name: '',
  code: '',
  gates: [],
  keeperId: place?.keeperId ?? '',
  posEnabled: place?.posEnabled ?? false,
  portalEnabled: place?.portalEnabled ?? false,
  sourceBranchId: place?.sourceBranchId ?? '',
});

const SwitchRow = ({
  control,
  name,
  label,
  icon,
}: {
  control: Control<PlaceValues>;
  name: 'posEnabled' | 'portalEnabled';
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

/** What a store or warehouse runs: tills, the shop portal, and where it gets its goods. */
export const SellingRows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <SwitchRow
        control={control}
        name="posEnabled"
        label={t('tills', 'Tills')}
        icon={IconCashRegister}
      />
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
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-branch', 'Pick a branch')}
            />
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
