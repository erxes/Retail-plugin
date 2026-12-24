import { unitQueries } from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconLabel,
  IconUsersGroup,
} from '@tabler/icons-react';
import { Input, PanelFormRow, Select, SelectBranches, StringArrayInput } from 'erxes-ui';
import { type Control, Controller, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { PlaceValues } from './placeRows.tsx';
import { KIND_INFO } from './usePlaces.ts';

// What only opening a place asks: what it is, its branch and department by name, and its gates.

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

/** Whether it is a warehouse or a store. */
export const KindRow = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const label = (kind: PlaceValues['kind']) => t(KIND_INFO[kind].key, KIND_INFO[kind].label);

  return (
    <Controller
      control={control}
      name="kind"
      render={({ field }) => (
        <PanelFormRow label={t('kind', 'Kind')} icon={IconCategory}>
          <Select
            value={field.value}
            onValueChange={(next) => field.onChange(next === 'store' ? 'store' : 'warehouse')}
          >
            <Select.Trigger aria-label={t('kind', 'Kind')}>
              <Select.Value>{label(field.value)}</Select.Value>
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="warehouse">{label('warehouse')}</Select.Item>
              <Select.Item value="store">{label('store')}</Select.Item>
            </Select.Content>
          </Select>
        </PanelFormRow>
      )}
    />
  );
};

/** The branch it opens at: one core has (no branch is added), or a new one by name. */
export const BranchRows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const picked = useWatch({ control, name: 'branchId' }) !== '';

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('branch', 'Branch')}
            icon={IconBuilding}
            hint={t(
              'branch-open-hint',
              'Pick a branch core has, or leave it empty and name a new one',
            )}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('new-branch', 'A new branch')}
            />
          </PanelFormRow>
        )}
      />
      {!picked && (
        <>
          <Controller
            control={control}
            name="name"
            rules={{ validate: (value, values) => values.branchId !== '' || value.trim() !== '' }}
            render={({ field, fieldState }) => (
              <PanelFormRow
                label={t('name', 'Name')}
                icon={IconLabel}
                required
                htmlFor="place-name"
                error={fieldState.error ? t('required', 'Required') : undefined}
              >
                <Input id="place-name" {...field} />
              </PanelFormRow>
            )}
          />
          <PanelFormRow label={t('code', 'Code')} icon={IconHash} htmlFor="place-code">
            <Controller
              control={control}
              name="code"
              render={({ field }) => <Input id="place-code" {...field} />}
            />
          </PanelFormRow>
        </>
      )}
    </>
  );
};

/** The name of a new department, while none core has is picked. */
export const NewDepartmentRow = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const picked = useWatch({ control, name: 'departmentId' }) !== '';

  if (picked) return null;

  return (
    <Controller
      control={control}
      name="departmentName"
      rules={{ validate: (value, values) => values.departmentId !== '' || value.trim() !== '' }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={t('new-department', 'New department')}
          icon={IconUsersGroup}
          htmlFor="place-department"
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Input
            id="place-department"
            placeholder={t('department-example', 'Бөөний борлуулалт')}
            {...field}
          />
        </PanelFormRow>
      )}
    />
  );
};

/** Where keepers pick in a new warehouse; none, and one general list picks everything. */
export const GatesRow = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="gates"
      render={({ field }) => (
        <PanelFormRow
          label={t('gates', 'Gates')}
          icon={IconDoorEnter}
          htmlFor="place-gates"
          hint={t(
            'gates-hint',
            'Where keepers pick: drinks, cold, household… None, and one general list picks all',
          )}
        >
          <StringArrayInput
            id="place-gates"
            value={field.value}
            onValueChange={field.onChange}
            placeholder={t('gate-name', 'A gate’s name, then Enter')}
          />
        </PanelFormRow>
      )}
    />
  );
};
