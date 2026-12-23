import {
  IconCalendar,
  IconCalendarDue,
  IconCash,
  IconNotes,
  IconReceipt2,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  DatePicker,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  useMoney,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import {
  type Control,
  Controller,
  type FieldPath,
  type FieldValues,
  useForm,
  type UseFormReturn,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import {
  type CreditAccount,
  REPAYMENT_METHODS,
  type RepaymentMethod,
  useCreditLabels,
  useCreditRefresh,
} from './useCredit.ts';
import { CURRENCY } from '~/components/currency.ts';
import { FormError } from '~/components/FormError.tsx';

const DateRow = <T extends FieldValues>({
  control,
  name,
  label,
  icon,
  hint,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  icon: typeof IconCalendar;
  hint?: string;
}) => (
  <PanelFormRow label={label} icon={icon} hint={hint}>
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <DatePicker
          mode="single"
          variant="ghost"
          value={field.value ?? undefined}
          onChange={(next) => field.onChange(next instanceof Date ? next : null)}
        />
      )}
    />
  </PanelFormRow>
);

const MethodSelect = ({
  value,
  onChange,
}: {
  value: RepaymentMethod;
  onChange: (method: RepaymentMethod) => void;
}) => {
  const { methods } = useCreditLabels();

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const method = REPAYMENT_METHODS.find((option) => option === next);

        if (method) onChange(method);
      }}
    >
      <Select.Trigger id="repay-method">
        <Select.Value>{methods[value]}</Select.Value>
      </Select.Trigger>
      <Select.Content>
        {REPAYMENT_METHODS.map((method) => (
          <Select.Item key={method} value={method}>
            {methods[method]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

interface RepayValues {
  amount: string;
  method: RepaymentMethod;
  occurredAt: Date | null;
  note: string;
}

const emptyRepayment = (): RepayValues => ({
  amount: '',
  method: 'cash',
  occurredAt: new Date(),
  note: '',
});

/** How much came in: up to what is owed beyond the transfers waiting to be matched. */
const RepayAmountRow = ({
  form,
  account,
}: {
  form: UseFormReturn<RepayValues>;
  account: CreditAccount;
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  // What waits to be matched is paid already: it is not taken a second time.
  const open = Math.max(0, account.balance - account.waiting);

  return (
    <PanelFormRow
      label={t('amount', 'Amount')}
      icon={IconReceipt2}
      htmlFor="repay-amount"
      error={form.formState.errors.amount && t('required', 'Required')}
      hint={
        account.waiting > 0
          ? t('repay-besides-waiting', {
              amount: money(open, CURRENCY),
              defaultValue: 'Besides the transfer above: up to {{amount}}',
            })
          : undefined
      }
    >
      <Input
        id="repay-amount"
        type="number"
        min={0}
        step={amountStep(CURRENCY)}
        className="text-right"
        {...form.register('amount', { validate: (value) => Number(value) > 0 })}
      />
    </PanelFormRow>
  );
};

export const RepayForm = ({
  account,
  before,
  after,
}: {
  account: CreditAccount;
  before: ReactNode;
  after: ReactNode;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useCreditRefresh();
  const form = useForm<RepayValues>({ defaultValues: emptyRepayment() });

  const repay = useMutation(
    orpc.credit.repay.mutationOptions({
      onSuccess: () => {
        form.reset(emptyRepayment());
        refresh();
      },
    }),
  );

  const save = form.handleSubmit(({ amount, method, occurredAt, note }) =>
    repay.mutate({
      companyId: account.companyId,
      amount: fromAmountInput(amount, CURRENCY),
      method,
      occurredAt: occurredAt ?? undefined,
      note,
    }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset(emptyRepayment())}
        saving={repay.isPending}
        saveLabel={t('take-repayment', 'Take repayment')}
      >
        {before}
        <RepayAmountRow form={form} account={account} />
        <Controller
          control={form.control}
          name="method"
          render={({ field }) => (
            <PanelFormRow label={t('paid-by', 'Paid by')} icon={IconCash} htmlFor="repay-method">
              <MethodSelect value={field.value} onChange={field.onChange} />
            </PanelFormRow>
          )}
        />
        <DateRow
          control={form.control}
          name="occurredAt"
          label={t('paid-on', 'Paid on')}
          icon={IconCalendar}
        />
        <PanelFormRow label={t('note', 'Note')} icon={IconNotes} htmlFor="repay-note">
          <Input id="repay-note" {...form.register('note')} />
        </PanelFormRow>
        <FormError error={repay.error} />
        {after}
      </PanelFormLayout>
    </form>
  );
};

interface AdjustValues {
  amount: string;
  dueAt: Date | null;
  note: string;
}

const EMPTY_ADJUSTMENT: AdjustValues = { amount: '', dueAt: null, note: '' };

export const AdjustForm = ({ account }: { account: CreditAccount }) => {
  const { t } = useTranslation('retail');
  const refresh = useCreditRefresh();
  const form = useForm<AdjustValues>({ defaultValues: EMPTY_ADJUSTMENT });

  const adjust = useMutation(
    orpc.credit.adjust.mutationOptions({
      onSuccess: () => {
        form.reset(EMPTY_ADJUSTMENT);
        refresh();
      },
    }),
  );

  const save = form.handleSubmit(({ amount, dueAt, note }) => {
    const minor = fromAmountInput(amount, CURRENCY);

    adjust.mutate({
      companyId: account.companyId,
      amount: minor,
      dueAt: minor > 0 && dueAt ? dueAt : undefined,
      note,
    });
  });

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset(EMPTY_ADJUSTMENT)}
        saving={adjust.isPending}
        saveLabel={t('adjust-debt', 'Adjust debt')}
      >
        <PanelFormRow
          label={t('amount', 'Amount')}
          icon={IconReceipt2}
          htmlFor="adjust-amount"
          hint={t('adjust-debt-hint', 'Plus adds debt, minus takes it off.')}
          error={form.formState.errors.amount && t('required', 'Required')}
        >
          <Input
            id="adjust-amount"
            type="number"
            step={amountStep(CURRENCY)}
            className="text-right"
            {...form.register('amount', { validate: (value) => Number(value) !== 0 })}
          />
        </PanelFormRow>
        <DateRow
          control={form.control}
          name="dueAt"
          label={t('due', 'Due')}
          icon={IconCalendarDue}
          hint={t('adjust-due-hint', 'Added debt is due now unless you pick a day.')}
        />
        <PanelFormRow
          label={t('why', 'Why')}
          icon={IconNotes}
          htmlFor="adjust-debt-note"
          error={form.formState.errors.note && t('required', 'Required')}
        >
          <Input
            id="adjust-debt-note"
            {...form.register('note', { validate: (value) => value.trim() !== '' })}
          />
        </PanelFormRow>
        <FormError error={adjust.error} />
      </PanelFormLayout>
    </form>
  );
};
