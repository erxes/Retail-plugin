import { memberQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import {
  IconBuildingStore,
  IconCalendar,
  IconListCheck,
  IconNote,
  IconPlus,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  DatePicker,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  SelectCompany,
  SelectMember,
  Textarea,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import type { StoreVisit } from './useVisits.tsx';

interface VisitValues {
  storeId: string;
  assignedTo: string;
  plannedAt: Date | null;
  note: string;
  checks: { label: string }[];
}

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const PlanRows = ({ control }: { control: Control<VisitValues> }) => {
  const { t } = useTranslation('retail');
  const required = (invalid: boolean) => (invalid ? t('required', 'Required') : undefined);

  return (
    <>
      <Controller
        control={control}
        name="storeId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('store', 'Store')}
            icon={IconBuildingStore}
            required
            error={required(Boolean(fieldState.error))}
          >
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-store', 'Pick a store')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="assignedTo"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('merchandiser', 'Merchandiser')}
            icon={IconUser}
            required
            error={required(Boolean(fieldState.error))}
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
      <Controller
        control={control}
        name="plannedAt"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('planned-on', 'Planned on')}
            icon={IconCalendar}
            required
            error={required(Boolean(fieldState.error))}
          >
            <DatePicker
              mode="single"
              variant="ghost"
              value={field.value ?? undefined}
              onChange={(next) => field.onChange(next instanceof Date ? next : null)}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const ChecklistEditor = ({ control }: { control: Control<VisitValues> }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'checks' });

  return (
    <PanelSection title={t('checklist', 'Checklist')}>
      <div className="flex flex-col gap-2">
        {fields.map((item, index) => (
          <div key={item.id} className="flex items-center gap-2">
            <IconListCheck className="size-4 shrink-0 text-muted-foreground" />
            <Controller
              control={control}
              name={`checks.${index}.label`}
              render={({ field }) => (
                <Input
                  aria-label={t('check-item', 'Thing to check')}
                  className="min-w-0 flex-1"
                  {...field}
                />
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('remove-check', 'Remove')}
              onClick={() => remove(index)}
            >
              <IconTrash />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => append({ label: '' })}
        >
          <IconPlus />
          {t('add-check', 'Add a check')}
        </Button>
      </div>
    </PanelSection>
  );
};

const useUsualChecks = () => {
  const { t } = useTranslation('retail');

  return [
    t('check-shelf', 'Shelf and facings as agreed'),
    t('check-prices', 'Price tags on every product'),
    t('check-expiry', 'Nothing expired or close to it on the shelf'),
    t('check-stock', 'Enough stock on the shelf and in the back'),
    t('check-promo', 'Promotion materials in place'),
  ].map((label) => ({ label }));
};

export const VisitForm = ({
  visit,
  before,
  onSaved,
  onCancel,
}: {
  visit?: StoreVisit;
  before?: ReactNode;
  onSaved?: (visit: StoreVisit) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const usual = useUsualChecks();

  const form = useForm<VisitValues>({
    defaultValues: {
      storeId: visit?.storeId ?? '',
      assignedTo: visit?.assignedTo ?? '',
      plannedAt: visit?.plannedAt ?? null,
      note: visit?.note ?? '',
      checks: visit ? [] : usual,
    },
  });

  const onSuccess = (saved: StoreVisit) => {
    void queryClient.invalidateQueries({ queryKey: orpc.visits.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });
    onSaved?.(saved);
  };

  const create = useMutation(orpc.visits.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.visits.update.mutationOptions({ onSuccess }));
  const { error, isPending } = visit ? update : create;

  const save = form.handleSubmit(({ checks, plannedAt, ...values }) => {
    if (!plannedAt) return;

    if (visit) update.mutate({ id: visit.id, plannedAt, ...values });
    else
      create.mutate({
        ...values,
        plannedAt,
        checks: checks.map((check) => check.label.trim()).filter(Boolean),
      });
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={visit ? t('save', 'Save') : t('plan-visit', 'Plan visit')}
      >
        {before}
        <PlanRows control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="visit-note">
          <Textarea id="visit-note" {...form.register('note')} />
        </PanelFormRow>
        {!visit && <ChecklistEditor control={form.control} />}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
