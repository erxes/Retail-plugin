import {
  IconCalendarEvent,
  IconCalendarOff,
  IconDiscount,
  IconHash,
  IconLabel,
  IconReceipt2,
  IconRepeat,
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
  toAmountInput,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { type Coupon, useLoyaltyRefresh } from './useLoyalty.ts';
import { afterDay, dayBefore } from '~/components/days.ts';
import { CURRENCY } from '~/components/currency.ts';

interface CouponValues {
  code: string;
  name: string;
  kind: Coupon['kind'];
  value: string;
  minTotal: string;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | '';
}

const defaultsOf = (coupon?: Coupon): CouponValues => ({
  code: coupon?.code ?? '',
  name: coupon?.name ?? '',
  kind: coupon?.kind ?? 'percent',
  value: coupon
    ? coupon.kind === 'percent'
      ? String(coupon.value)
      : toAmountInput(coupon.value, CURRENCY)
    : '',
  minTotal: coupon?.minTotal ? toAmountInput(coupon.minTotal, CURRENCY) : '',
  startsAt: coupon?.startsAt ?? null,
  endsAt: dayBefore(coupon?.endsAt ?? null),
  usageLimit: coupon?.usageLimit ?? '',
});

const inputOf = ({ value, minTotal, usageLimit, ...values }: CouponValues) => ({
  ...values,
  endsAt: afterDay(values.endsAt),
  value: values.kind === 'percent' ? Number(value) : fromAmountInput(value, CURRENCY),
  minTotal: minTotal === '' ? 0 : fromAmountInput(minTotal, CURRENCY),
  usageLimit: usageLimit === '' ? null : usageLimit,
});

const DiscountRows = ({ control }: { control: Control<CouponValues> }) => {
  const { t } = useTranslation('retail');
  const kind = useWatch({ control, name: 'kind' });
  const kinds = { percent: t('percent-off', 'Percent off'), amount: t('amount-off', 'Amount off') };

  return (
    <>
      <Controller
        control={control}
        name="kind"
        render={({ field }) => (
          <PanelFormRow label={t('discount', 'Discount')} icon={IconDiscount}>
            <Select
              value={field.value}
              onValueChange={(next) => field.onChange(next === 'amount' ? 'amount' : 'percent')}
            >
              <Select.Trigger aria-label={t('discount', 'Discount')}>
                <Select.Value>{kinds[field.value]}</Select.Value>
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="percent">{kinds.percent}</Select.Item>
                <Select.Item value="amount">{kinds.amount}</Select.Item>
              </Select.Content>
            </Select>
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="value"
        rules={{ validate: (value) => Number(value) > 0 }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={kind === 'percent' ? t('percent', 'Percent') : t('amount', 'Amount')}
            icon={IconDiscount}
            required
            htmlFor="coupon-value"
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Input
              id="coupon-value"
              type="number"
              min={0}
              max={kind === 'percent' ? 100 : undefined}
              step={kind === 'percent' ? 1 : amountStep(CURRENCY)}
              {...field}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const LimitRows = ({ control }: { control: Control<CouponValues> }) => {
  const { t } = useTranslation('retail');

  const day = (name: 'startsAt' | 'endsAt', label: string, icon: typeof IconCalendarEvent) => (
    <PanelFormRow label={label} icon={icon}>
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

  return (
    <>
      <Controller
        control={control}
        name="minTotal"
        render={({ field }) => (
          <PanelFormRow
            label={t('min-total', 'Order at least')}
            icon={IconReceipt2}
            htmlFor="coupon-min"
          >
            <Input id="coupon-min" type="number" min={0} step={amountStep(CURRENCY)} {...field} />
          </PanelFormRow>
        )}
      />
      {day('startsAt', t('starts', 'Starts'), IconCalendarEvent)}
      {day('endsAt', t('ends', 'Ends'), IconCalendarOff)}
      <Controller
        control={control}
        name="usageLimit"
        render={({ field }) => (
          <PanelFormRow
            label={t('usage-limit', 'Usage limit')}
            icon={IconRepeat}
            hint={t('usage-limit-hint', 'How many orders may use it; empty is no limit.')}
          >
            <Input.Number
              aria-label={t('usage-limit', 'Usage limit')}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

export const CouponForm = ({
  coupon,
  before,
  onSaved,
  onCancel,
}: {
  coupon?: Coupon;
  before?: ReactNode;
  onSaved?: (coupon: Coupon) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useLoyaltyRefresh();
  const form = useForm<CouponValues>({ defaultValues: defaultsOf(coupon) });

  const onSuccess = (saved: Coupon) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.coupons.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.coupons.update.mutationOptions({ onSuccess }));
  const { error, isPending } = coupon ? update : create;

  const save = form.handleSubmit((values) => {
    if (coupon) update.mutate({ id: coupon.id, ...inputOf(values) });
    else create.mutate(inputOf(values));
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={coupon ? t('save', 'Save') : t('add-coupon', 'Add coupon')}
      >
        {before}
        <Controller
          control={form.control}
          name="code"
          rules={{ validate: (value) => value.trim().length >= 3 }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('code', 'Code')}
              icon={IconHash}
              required
              htmlFor="coupon-code"
              error={fieldState.error ? t('code-length', 'At least 3 characters') : undefined}
            >
              <Input id="coupon-code" {...field} />
            </PanelFormRow>
          )}
        />
        <PanelFormRow label={t('name', 'Name')} icon={IconLabel} htmlFor="coupon-name">
          <Input id="coupon-name" {...form.register('name')} />
        </PanelFormRow>
        <DiscountRows control={form.control} />
        <LimitRows control={form.control} />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
