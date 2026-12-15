import {
  IconCash,
  IconCreditCard,
  IconDeviceMobile,
  IconGift,
  IconReceipt,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  toAmountInput,
  useMoney,
} from 'erxes-ui';
import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { type UseFormRegister, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { type Order, useSellingRefresh } from './useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';

interface PayValues {
  cashAmount: string;
  cardAmount: string;
  mobileAmount: string;
  creditAmount: string;
  voucherCode: string;
}

const amountOf = (value: string) => (value === '' ? 0 : fromAmountInput(value, CURRENCY));

const paymentInput = (values: PayValues) => ({
  cashAmount: amountOf(values.cashAmount),
  cardAmount: amountOf(values.cardAmount),
  mobileAmount: amountOf(values.mobileAmount),
  creditAmount: amountOf(values.creditAmount),
  voucherCode: values.voucherCode || null,
});

const cashFor = (total: number): PayValues => ({
  cashAmount: total ? toAmountInput(total, CURRENCY) : '',
  cardAmount: '',
  mobileAmount: '',
  creditAmount: '',
  voucherCode: '',
});

const AmountRow = ({
  name,
  label,
  icon,
  register,
}: {
  name: Exclude<keyof PayValues, 'voucherCode'>;
  label: string;
  icon: Icon;
  register: UseFormRegister<PayValues>;
}) => (
  <PanelFormRow label={label} icon={icon} htmlFor={`pay-${name}`}>
    <Input
      id={`pay-${name}`}
      type="number"
      min={0}
      step={amountStep(CURRENCY)}
      className="text-right"
      {...register(name)}
    />
  </PanelFormRow>
);

const PaymentRows = ({
  register,
  withCredit,
}: {
  register: UseFormRegister<PayValues>;
  withCredit: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <AmountRow name="cashAmount" label={t('cash', 'Cash')} icon={IconCash} register={register} />
      <AmountRow
        name="cardAmount"
        label={t('card', 'Card')}
        icon={IconCreditCard}
        register={register}
      />
      <AmountRow
        name="mobileAmount"
        label={t('mobile', 'Mobile')}
        icon={IconDeviceMobile}
        register={register}
      />
      {withCredit && (
        <AmountRow
          name="creditAmount"
          label={t('credit', 'On credit')}
          icon={IconReceipt}
          register={register}
        />
      )}
      <PanelFormRow
        label={t('voucher-code', 'Gift voucher')}
        icon={IconGift}
        htmlFor="pay-voucher"
        hint={t('voucher-code-hint', 'It pays up to its amount; the rest is paid as above.')}
      >
        <Input id="pay-voucher" {...register('voucherCode')} />
      </PanelFormRow>
    </>
  );
};

export const PayForm = ({ order, before }: { order: Order; before?: ReactNode }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const refresh = useSellingRefresh();
  const form = useForm<PayValues>({ defaultValues: cashFor(order.total) });
  const pay = useMutation(orpc.orders.pay.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit((values) => pay.mutate({ id: order.id, ...paymentInput(values) }));

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={pay.isPending}
        saveLabel={t('take-payment-of', {
          amount: money(order.total, order.currency),
          defaultValue: 'Take {{amount}}',
        })}
      >
        {before}
        <PaymentRows register={form.register} withCredit={order.companyId !== null} />
        {pay.error && (
          <p role="alert" className="text-xs text-destructive">
            {pay.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
