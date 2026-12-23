import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { orpc } from '~/orpc.ts';
import {
  DepartmentRow,
  KeeperRow,
  LocationRows,
  type PlaceValues,
  SellingRows,
  valuesOf,
} from './placeRows.tsx';
import { PaymentTypesRows } from './PaymentTypesRows.tsx';
import { type Place, usePlacesRefresh } from './usePlaces.ts';

/**
 * A place's department, where it stands, its general list's keeper, its tills, portal and source,
 * and the accounts it takes transfers to on delivery.
 */
export const PlaceSettingsForm = ({ place, before }: { place: Place; before?: ReactNode }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<PlaceValues>({ defaultValues: valuesOf(place) });

  const update = useMutation(orpc.places.update.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit((values) =>
    update.mutate({
      branchId: place.branchId,
      keeperId: values.keeperId || null,
      portalEnabled: values.portalEnabled,
      sourceBranchId: values.sourceBranchId || null,
      address: values.address,
      paymentTypes: values.paymentTypes,
      ...(values.departmentId ? { departmentId: values.departmentId } : {}),
      ...(values.aimag ? { aimag: values.aimag } : {}),
    }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={update.isPending}
        saveLabel={t('save', 'Save')}
      >
        {before}
        <DepartmentRow control={form.control} />
        <LocationRows control={form.control} />
        {place.kind === 'warehouse' && <KeeperRow control={form.control} />}
        <SellingRows control={form.control} branchId={place.branchId} />
        <PaymentTypesRows control={form.control} />
        <FormError error={update.error} />
      </PanelFormLayout>
    </form>
  );
};
