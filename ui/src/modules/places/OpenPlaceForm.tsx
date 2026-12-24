import { unitQueries } from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconLabel,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectBranches,
  StringArrayInput,
  useUnits,
} from 'erxes-ui';
import { type Control, Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import type { Aimag } from '@/regions/useRegions.ts';
import { orpc } from '~/orpc.ts';
import {
  DepartmentRow,
  KeeperRow,
  LocationRows,
  type PlaceValues,
  SellingRows,
  valuesOf,
} from './placeRows.tsx';
import { KIND_INFO, type PlaceWithGates, usePlaces, usePlacesRefresh } from './usePlaces.ts';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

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

/** The branch it opens at: one core has (no branch is added), or a new one by name. */
const BranchRows = ({ control }: { control: Control<PlaceValues> }) => {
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

const NewDepartmentRow = ({ control }: { control: Control<PlaceValues> }) => {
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
const GatesRow = ({ control }: { control: Control<PlaceValues> }) => {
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

/** «1 шинэ салбар · 6 хаалга · касстай»: what opening it adds, before it saves. */
const Summary = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const values = useWatch({ control });
  const { units } = useUnits(unitQueries, 'branch');
  const places = usePlaces().data?.items ?? [];
  const name = (values.name ?? '').trim().toLocaleLowerCase();

  const reused =
    values.branchId !== '' ||
    units.some((unit) => unit.name.trim().toLocaleLowerCase() === name && name !== '');

  const taken = places.some(
    (place) =>
      place.branchId === values.branchId ||
      (name !== '' && place.name.toLocaleLowerCase() === name),
  );

  const gates = values.kind === 'warehouse' ? (values.gates?.length ?? 0) : 0;

  const parts = [
    reused
      ? t('branch-reused', 'Its branch core has: none added')
      : t('branch-new', '1 new branch'),
    values.departmentId
      ? t('department-reused', 'its department core has')
      : t('department-new', '1 new department'),
    t('gates-count', { count: gates, defaultValue: '{{count}} gates' }),
    values.withPos ? t('tills-some', 'with tills') : t('tills-none', 'no tills'),
  ];

  return (
    <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
      {taken ? t('place-taken', 'This branch is a warehouse or store already') : parts.join(' · ')}
    </p>
  );
};

/**
 * «Агуулах нээх»: a warehouse or store at a branch and the department whose stock it keeps,
 * either picked from core or made with it, and its gates in retail.
 */
export const OpenPlaceForm = ({
  kind,
  aimag,
  onSaved,
  onCancel,
}: {
  kind: PlaceValues['kind'];
  aimag?: Aimag;
  onSaved: (place: PlaceWithGates) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<PlaceValues>({
    defaultValues: { ...valuesOf(), kind, aimag: aimag ?? '', withPos: kind === 'store' },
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

  const save = form.handleSubmit((values) => {
    if (!values.aimag) return;

    open.mutate({
      kind: values.kind,
      aimag: values.aimag,
      address: values.address,
      ...(values.branchId
        ? { branchId: values.branchId }
        : { name: values.name, code: values.code.trim() || undefined }),
      ...(values.departmentId
        ? { departmentId: values.departmentId }
        : { departmentName: values.departmentName }),
      keeperId: values.keeperId || undefined,
      withPos: values.withPos,
      portalEnabled: values.portalEnabled,
      sourceBranchId: values.sourceBranchId || null,
      gates: values.kind === 'warehouse' ? values.gates.map((gate) => ({ name: gate })) : [],
    });
  });

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={open.isPending}
        saveLabel={t('open-place', 'Open')}
      >
        <KindRow control={form.control} />
        <BranchRows control={form.control} />
        <DepartmentRow control={form.control} opening />
        <NewDepartmentRow control={form.control} />
        <LocationRows control={form.control} />
        {warehouse && <GatesRow control={form.control} />}
        <KeeperRow control={form.control} />
        <SellingRows control={form.control} opening />
        <Summary control={form.control} />
        <FormError error={open.error} />
      </PanelFormLayout>
    </form>
  );
};
