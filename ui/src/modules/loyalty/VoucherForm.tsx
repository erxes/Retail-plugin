import {
  IconCalendarOff,
  IconCurrencyDollar,
  IconHash,
  IconNotes,
  IconUser,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  DatePicker,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  SelectCustomer,
  Textarea,
} from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { orpc } from '~/orpc.ts';
import { type Voucher, useLoyaltyRefresh } from './useLoyalty.ts';
import { afterDay } from '~/components/days.ts';
import { CURRENCY } from '~/components/currency.ts';

interface VoucherValues {
  code: string;
  amount: string;
  customerId: string;
  expiresAt: Date | null;
  note: string;
}

const EMPTY: VoucherValues = { code: '', amount: '', customerId: '', expiresAt: null, note: '' };

const OwnerRows = ({ control }: { control: Control<VoucherValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="customerId"
        render={({ field }) => (
          <PanelFormRow label={t('customer', 'Customer')} icon={IconUser}>
            <SelectCustomer.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(typeof value === 'string' ? value : '')}
              placeholder={t('pick-customer', 'Pick a customer')}
            />
          </PanelFormRow>
        )}
      />
      <PanelFormRow label={t('expires', 'Expires')} icon={IconCalendarOff}>
        <Controller
          control={control}
          name="expiresAt"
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
    </>
  );
};

export const VoucherForm = ({
  onSaved,
  onCancel,
}: {
  onSaved: (voucher: Voucher) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useLoyaltyRefresh();
  const form = useForm<VoucherValues>({ defaultValues: EMPTY });

  const create = useMutation(
    orpc.vouchers.create.mutationOptions({
      onSuccess: (saved) => {
        refresh();
        onSaved(saved);
      },
    }),
  );

  const save = form.handleSubmit(({ code, amount, customerId, ...values }) =>
    create.mutate({
      ...values,
      expiresAt: afterDay(values.expiresAt),
      code: code || undefined,
      amount: fromAmountInput(amount, CURRENCY),
      customerId: customerId || null,
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel}
        saving={create.isPending}
        saveLabel={t('issue-voucher', 'Issue voucher')}
      >
        <Controller
          control={form.control}
          name="amount"
          rules={{ validate: (value) => Number(value) > 0 }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('amount', 'Amount')}
              icon={IconCurrencyDollar}
              required
              htmlFor="voucher-amount"
              error={fieldState.error ? t('required', 'Required') : undefined}
            >
              <Input
                id="voucher-amount"
                type="number"
                min={0}
                step={amountStep(CURRENCY)}
                {...field}
              />
            </PanelFormRow>
          )}
        />
        <PanelFormRow
          label={t('code', 'Code')}
          icon={IconHash}
          htmlFor="voucher-code"
          hint={t('voucher-code-empty', 'Left empty, one is made.')}
        >
          <Input id="voucher-code" {...form.register('code')} />
        </PanelFormRow>
        <OwnerRows control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNotes} htmlFor="voucher-note">
          <Textarea id="voucher-note" {...form.register('note')} />
        </PanelFormRow>
        {create.error && (
          <p role="alert" className="text-xs text-destructive">
            {create.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
