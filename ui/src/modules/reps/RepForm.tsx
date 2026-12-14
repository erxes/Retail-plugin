import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconMap2,
  IconTag,
  IconTarget,
  IconUser,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  fromAmountInput,
  Input,
  MultipleSelector,
  PanelFormLayout,
  PanelFormRow,
  SelectBranches,
  SelectCompany,
  SelectMember,
  toAmountInput,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { useZones } from '@/b2b/useB2b.tsx';
import { orpc } from '~/orpc.ts';
import { type Rep, useRepsRefresh } from './useReps.ts';

const CURRENCY = 'MNT';

/** A rep row as the form edits it: the target as the tugrik its field shows. */
type RepValues = Pick<Rep, 'userId' | 'branchId' | 'zoneIds' | 'supplierIds'> & {
  monthlyTarget: string;
};

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const pickedIds = (value: string | string[] | null | undefined) =>
  Array.isArray(value) ? value : value ? [value] : [];

const ZonesRow = ({ control }: { control: Control<RepValues> }) => {
  const { t } = useTranslation('retail');
  const zones = useZones().data?.items ?? [];
  const options = zones.map((zone) => ({ value: zone.id, label: `${zone.code} · ${zone.name}` }));

  return (
    <Controller
      control={control}
      name="zoneIds"
      render={({ field }) => (
        <PanelFormRow
          label={t('zones', 'Distribution zones')}
          icon={IconMap2}
          hint={t('rep-zones-hint', 'The stores they serve; none: every store')}
        >
          <MultipleSelector
            options={options}
            value={options.filter((option) => field.value.includes(option.value))}
            onChange={(picked) => field.onChange(picked.map((option) => option.value))}
            placeholder={t('pick-zones', 'Pick zones')}
          />
        </PanelFormRow>
      )}
    />
  );
};

const ScopeRows = ({ control }: { control: Control<RepValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="branchId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('sells-from', 'Sells from')}
            icon={IconBuildingWarehouse}
            required
            hint={t('sells-from-hint', 'The warehouse or store their orders leave from')}
            error={fieldState.error ? t('required', 'Required') : undefined}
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
      <ZonesRow control={control} />
      <Controller
        control={control}
        name="supplierIds"
        render={({ field }) => (
          <PanelFormRow
            label={t('brands', 'Brands')}
            icon={IconTag}
            hint={t(
              'brands-hint',
              'A brand rep sells only these suppliers’ goods; none: an own rep',
            )}
          >
            <SelectCompany.Field
              mode="multiple"
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedIds(value))}
              placeholder={t('pick-suppliers', 'Pick suppliers')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const MemberRow = ({ control }: { control: Control<RepValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="userId"
      rules={{ required: true }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={t('member', 'Member')}
          icon={IconUser}
          required
          error={fieldState.error ? t('required', 'Required') : undefined}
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

const TargetRow = ({ control }: { control: Control<RepValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow
      label={t('monthly-target', 'Monthly target')}
      icon={IconTarget}
      htmlFor="rep-target"
    >
      <Controller
        control={control}
        name="monthlyTarget"
        render={({ field }) => (
          <Input
            id="rep-target"
            type="number"
            min={0}
            step={amountStep(CURRENCY)}
            className="text-right"
            {...field}
          />
        )}
      />
    </PanelFormRow>
  );
};

/** A member as a sales rep: where they sell from, their zones, brands and monthly target. */
export const RepForm = ({
  rep,
  before,
  onSaved,
  onCancel,
}: {
  rep?: Rep;
  before?: ReactNode;
  onSaved?: (rep: Rep) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useRepsRefresh();

  const form = useForm<RepValues>({
    defaultValues: {
      userId: rep?.userId ?? '',
      branchId: rep?.branchId ?? '',
      zoneIds: rep?.zoneIds ?? [],
      supplierIds: rep?.supplierIds ?? [],
      monthlyTarget: rep ? toAmountInput(rep.monthlyTarget, CURRENCY) : '',
    },
  });

  const save = useMutation(
    orpc.reps.save.mutationOptions({
      onSuccess: (saved) => {
        refresh();
        onSaved?.(saved);
      },
    }),
  );

  const submit = form.handleSubmit(({ monthlyTarget, ...values }) =>
    save.mutate({
      ...values,
      monthlyTarget: monthlyTarget === '' ? 0 : fromAmountInput(monthlyTarget, CURRENCY),
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void submit(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={save.isPending}
        saveLabel={rep ? t('save', 'Save') : t('add-rep', 'Add a rep')}
      >
        {before}
        {!rep && <MemberRow control={form.control} />}
        <ScopeRows control={form.control} />
        <TargetRow control={form.control} />
        {save.error && (
          <p role="alert" className="text-xs text-destructive">
            {save.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
