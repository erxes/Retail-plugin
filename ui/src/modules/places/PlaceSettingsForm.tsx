import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout, PanelSection } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { orpc } from '~/orpc.ts';
import {
  DepartmentRow,
  LocationRows,
  type PlaceValues,
  PortalRow,
  SourceRow,
  valuesOf,
} from './placeRows.tsx';
import { PaymentTypesRows } from './PaymentTypesRows.tsx';
import { type Place, usePlacesRefresh } from './usePlaces.ts';

/**
 * What is set of a place: where it stands, the department whose stock it keeps, how it sells and
 * where it gets its goods, and the accounts it takes transfers to on delivery.
 */
export const PlaceSettingsForm = ({ place, before }: { place: Place; before?: ReactNode }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<PlaceValues>({ defaultValues: valuesOf(place) });

  const update = useMutation(orpc.places.update.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit((values) =>
    update.mutate({
      branchId: place.branchId,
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
        <PanelSection title={t('where-it-is', 'Where it is')} nested>
          <LocationRows control={form.control} />
        </PanelSection>
        <PanelSection title={t('its-stock', 'Its stock')} nested>
          <DepartmentRow control={form.control} />
          <SourceRow control={form.control} branchId={place.branchId} />
        </PanelSection>
        <PanelSection title={t('orders-and-delivery', 'Orders and delivery')} nested>
          <PortalRow control={form.control} />
          <PaymentTypesRows control={form.control} />
        </PanelSection>
        <FormError error={update.error} />
      </PanelFormLayout>
    </form>
  );
};
