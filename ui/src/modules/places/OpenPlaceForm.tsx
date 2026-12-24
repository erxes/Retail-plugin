import { unitQueries } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout, PanelSection, useUnits } from 'erxes-ui';
import { type Control, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import type { Aimag } from '@/regions/useRegions.ts';
import { orpc } from '~/orpc.ts';
import { BranchRows, GatesRow, KindRow, NewDepartmentRow } from './openPlaceRows.tsx';
import {
  DepartmentRow,
  KeeperRow,
  LocationRows,
  type PlaceValues,
  PortalRow,
  SourceRow,
  TillsRow,
  valuesOf,
} from './placeRows.tsx';
import { type PlaceWithGates, usePlaces, usePlacesRefresh } from './usePlaces.ts';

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

const Rows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const warehouse = useWatch({ control, name: 'kind' }) === 'warehouse';

  return (
    <>
      <KindRow control={control} />
      <BranchRows control={control} />
      <PanelSection title={t('where-it-is', 'Where it is')} nested>
        <LocationRows control={control} />
      </PanelSection>
      <PanelSection title={t('its-stock', 'Its stock')} nested>
        <DepartmentRow control={control} opening />
        <NewDepartmentRow control={control} />
        <SourceRow control={control} />
      </PanelSection>
      {warehouse && (
        <PanelSection title={t('gates-and-keepers', 'Gates and their keepers')} nested>
          <GatesRow control={control} />
          <KeeperRow control={control} />
        </PanelSection>
      )}
      <PanelSection title={t('selling', 'Selling')} nested>
        <TillsRow control={control} />
        <PortalRow control={control} />
      </PanelSection>
    </>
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
        <Rows control={form.control} />
        <Summary control={form.control} />
        <FormError error={open.error} />
      </PanelFormLayout>
    </form>
  );
};
