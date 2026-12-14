import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { Errors, KeeperRow, type PlaceValues, SellingRows, valuesOf } from './placeRows.tsx';
import { type Place, usePlacesRefresh } from './usePlaces.ts';

/** A place's keeper and, for a store or warehouse, its tills, portal and source. */
export const PlaceSettingsForm = ({ place, before }: { place: Place; before?: ReactNode }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<PlaceValues>({ defaultValues: valuesOf(place) });

  const update = useMutation(orpc.places.update.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit((values) =>
    update.mutate({
      branchId: place.branchId,
      keeperId: values.keeperId || null,
      ...(place.kind === 'gate'
        ? {}
        : {
            posEnabled: values.posEnabled,
            portalEnabled: values.portalEnabled,
            sourceBranchId: values.sourceBranchId || null,
          }),
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={update.isPending}
        saveLabel={t('save', 'Save')}
      >
        {before}
        <KeeperRow control={form.control} />
        {place.kind !== 'gate' && <SellingRows control={form.control} />}
        <Errors error={update.error} />
      </PanelFormLayout>
    </form>
  );
};
