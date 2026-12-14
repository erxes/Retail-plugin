import { unitQueries } from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconLabel,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectBranches,
  StringArrayInput,
} from 'erxes-ui';
import { type Control, Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { Errors, pickedId, type PlaceValues, SellingRows, valuesOf } from './placeRows.tsx';
import { KIND_INFO, type Place, usePlacesRefresh } from './usePlaces.ts';

const KindRow = ({ control }: { control: Control<PlaceValues> }) => {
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

const BranchRows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const existing = useWatch({ control, name: 'branchId' });

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('existing-branch', 'Existing branch')}
            icon={IconBuilding}
            hint={t('existing-branch-hint', 'Empty: a new branch in core, named below')}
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
      {!existing && (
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

/** «Агуулах нээх»: a warehouse or store, its branch and gates made in core or an existing branch taken. */
export const OpenPlaceForm = ({
  kind,
  onSaved,
  onCancel,
}: {
  kind: PlaceValues['kind'];
  onSaved: (place: Place) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<PlaceValues>({
    defaultValues: { ...valuesOf(), kind, posEnabled: kind === 'store' },
  });

  const warehouse = useWatch({ control: form.control, name: 'kind' }) === 'warehouse';

  const open = useMutation(
    orpc.places.open.mutationOptions({
      onSuccess: (place) => {
        refresh();
        onSaved(place);
      },
    }),
  );

  const save = form.handleSubmit(({ branchId, name, code, gates, keeperId: _keeper, ...values }) =>
    open.mutate({
      ...values,
      branchId: branchId || undefined,
      name: name.trim() || undefined,
      code: code.trim() || undefined,
      sourceBranchId: values.sourceBranchId || null,
      gates: values.kind === 'warehouse' ? gates.map((gate) => ({ name: gate })) : [],
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel}
        saving={open.isPending}
        saveLabel={t('open-place', 'Open')}
      >
        <KindRow control={form.control} />
        <BranchRows control={form.control} />
        {warehouse && (
          <Controller
            control={form.control}
            name="gates"
            render={({ field }) => (
              <PanelFormRow
                label={t('gates', 'Gates')}
                icon={IconDoorEnter}
                htmlFor="place-gates"
                hint={t(
                  'gates-hint',
                  'Each a branch under the warehouse: drinks, cold, household…',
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
        )}
        <SellingRows control={form.control} />
        <Errors error={open.error} />
      </PanelFormLayout>
    </form>
  );
};
