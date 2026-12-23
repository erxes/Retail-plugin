import { memberQueries } from '@erxes/core-contract/client';
import { IconArchive, IconHash, IconLabel, IconUser } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, PanelFormLayout, PanelFormRow, SelectMember } from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { type Gate, usePlacesRefresh } from './usePlaces.ts';

interface GateValues {
  name: string;
  code: string;
  keeperId: string;
}

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const GateKeeperRow = ({ control }: { control: Control<GateValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="keeperId"
      render={({ field }) => (
        <PanelFormRow
          label={t('keeper', 'Keeper')}
          icon={IconUser}
          hint={t('gate-keeper-hint', 'Picks this gate’s lists; a new keeper takes the open ones')}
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

/** An archived gate keeps its history and takes nothing new; its goods move elsewhere first. */
const ArchiveButton = ({ gate, onArchived }: { gate: Gate; onArchived: (gate: Gate) => void }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();
  const { ask } = useAsk();

  const archive = useMutation(
    orpc.places.archiveGate.mutationOptions({
      onSuccess: (archived) => {
        refresh();
        onArchived(archived);
      },
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="self-start"
        onClick={() =>
          ask(
            {
              message: t(
                'archive-gate-confirm',
                'Archive this gate? Move its goods to another gate first; its history stays.',
              ),
              act: t('archive-gate', 'Archive the gate'),
              destructive: true,
            },
            () => archive.mutate({ id: gate.id }),
          )
        }
      >
        <IconArchive />
        {t('archive-gate', 'Archive the gate')}
      </Button>
      <FormError error={archive.error} />
    </>
  );
};

/**
 * A warehouse's gate: where its keeper picks the goods placed there. Changing the keeper hands
 * them its open lists; an archived gate keeps its history and takes nothing new.
 */
export const GateForm = ({
  warehouseBranchId,
  gate,
  onSaved,
  onCancel,
}: {
  warehouseBranchId: string;
  gate?: Gate;
  onSaved: (gate: Gate) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();

  const form = useForm<GateValues>({
    defaultValues: {
      name: gate?.name ?? '',
      code: gate?.code ?? '',
      keeperId: gate?.keeperId ?? '',
    },
  });

  const done = {
    onSuccess: (saved: Gate) => {
      refresh();
      onSaved(saved);
    },
  };

  const add = useMutation(orpc.places.addGate.mutationOptions(done));
  const change = useMutation(orpc.places.updateGate.mutationOptions(done));

  const save = form.handleSubmit(({ name, code, keeperId }) =>
    gate
      ? change.mutate({ id: gate.id, name, code: code.trim() || null, keeperId: keeperId || null })
      : add.mutate({
          warehouseBranchId,
          name,
          code: code.trim() || undefined,
          keeperId: keeperId || undefined,
        }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={add.isPending || change.isPending}
        saveLabel={gate ? t('save', 'Save') : t('add-gate', 'Add a gate')}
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
        <GateKeeperRow control={form.control} />
        {gate && !gate.archivedAt && <ArchiveButton gate={gate} onArchived={onSaved} />}
        <FormError error={add.error ?? change.error} />
      </PanelFormLayout>
    </form>
  );
};
