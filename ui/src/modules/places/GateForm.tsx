import { IconHash, IconLabel } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Input, PanelFormLayout, PanelFormRow } from 'erxes-ui';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { Errors, KeeperRow, type PlaceValues, valuesOf } from './placeRows.tsx';
import { type Place, usePlacesRefresh } from './usePlaces.ts';

export const GateForm = ({
  warehouseBranchId,
  onSaved,
  onCancel,
}: {
  warehouseBranchId: string;
  onSaved: (gate: Place) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();
  const form = useForm<PlaceValues>({ defaultValues: valuesOf() });

  const add = useMutation(
    orpc.places.addGate.mutationOptions({
      onSuccess: (gate) => {
        refresh();
        onSaved(gate);
      },
    }),
  );

  const save = form.handleSubmit(({ name, code, keeperId }) =>
    add.mutate({
      warehouseBranchId,
      name,
      code: code.trim() || undefined,
      keeperId: keeperId || undefined,
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel}
        saving={add.isPending}
        saveLabel={t('add-gate', 'Add a gate')}
      >
        <Controller
          control={form.control}
          name="name"
          rules={{ validate: (value) => value.trim() !== '' }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('name', 'Name')}
              icon={IconLabel}
              required
              htmlFor="gate-name"
              error={fieldState.error ? t('required', 'Required') : undefined}
            >
              <Input id="gate-name" {...field} />
            </PanelFormRow>
          )}
        />
        <PanelFormRow label={t('code', 'Code')} icon={IconHash} htmlFor="gate-code">
          <Controller
            control={form.control}
            name="code"
            render={({ field }) => <Input id="gate-code" {...field} />}
          />
        </PanelFormRow>
        <KeeperRow control={form.control} />
        <Errors error={add.error} />
      </PanelFormLayout>
    </form>
  );
};
