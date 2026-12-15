import { unitQueries } from '@erxes/core-contract/client';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  amountStep,
  Button,
  fromAmountInput,
  Input,
  Label,
  SelectBranches,
  SelectCustomer,
  SelectProduct,
  useMoney,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useFieldArray, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { productQueries } from '@/products/productQueries.ts';
import { orpc } from '~/orpc.ts';
import { EMPTY_LINE } from './OrderLines.tsx';
import type { OrderValues } from './OrderForm.tsx';
import { CURRENCY } from '~/components/currency.ts';

export type SaleValues = OrderValues;

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-4 rounded-lg border bg-background p-5">
    <h2 className="text-base font-semibold">{title}</h2>
    {children}
  </section>
);

const Field = ({ id, label, children }: { id?: string; label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2">
    <Label htmlFor={id}>{label}</Label>
    {children}
  </div>
);

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

export const SaleFields = ({ control }: { control: Control<SaleValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label={t('branch', 'Branch')}>
        <Controller
          control={control}
          name="branchId"
          rules={{ required: true }}
          render={({ field, fieldState }) => (
            <>
              <SelectBranches.Field
                units={unitQueries}
                value={field.value}
                onValueChange={(value) => field.onChange(pickedId(value))}
                placeholder={t('pick-branch', 'Pick a branch')}
              />
              {fieldState.error && (
                <p role="alert" className="text-xs text-destructive">
                  {t('required', 'Required')}
                </p>
              )}
            </>
          )}
        />
      </Field>
      <Field label={t('customer', 'Customer')}>
        <Controller
          control={control}
          name="customerId"
          render={({ field }) => (
            <SelectCustomer.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-customer', 'Pick a customer')}
            />
          )}
        />
      </Field>
      <Field id="pos-coupon" label={t('coupon-code', 'Coupon code')}>
        <Controller
          control={control}
          name="couponCode"
          render={({ field }) => <Input id="pos-coupon" {...field} />}
        />
      </Field>
      <Field label={t('points-spent', 'Points spent')}>
        <Controller
          control={control}
          name="pointsSpent"
          render={({ field }) => (
            <Input.Number
              aria-label={t('points-spent', 'Points spent')}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          )}
        />
      </Field>
    </div>
  );
};

const LineFields = ({
  control,
  index,
  onRemove,
}: {
  control: Control<SaleValues>;
  index: number;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex items-center gap-2">
      <Controller
        control={control}
        name={`lines.${index}.productId`}
        render={({ field }) => (
          <SelectProduct.Field
            products={productQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(pickedId(value))}
            placeholder={t('pick-product', 'Pick a product')}
            className="min-w-0 flex-1"
          />
        )}
      />
      <Controller
        control={control}
        name={`lines.${index}.quantity`}
        render={({ field }) => (
          <Input.Number
            scale={3}
            aria-label={t('quantity', 'Quantity')}
            className="w-24 text-right"
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        )}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('remove-line', 'Remove the product')}
        onClick={onRemove}
      >
        <IconTrash />
      </Button>
    </div>
  );
};

export const LinesFields = ({ control }: { control: Control<SaleValues> }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  return (
    <div className="flex flex-col gap-3">
      {fields.map((field, index) => (
        <LineFields key={field.id} control={control} index={index} onRemove={() => remove(index)} />
      ))}
      <Button
        type="button"
        variant="secondary"
        className="self-start"
        onClick={() => append(EMPTY_LINE)}
      >
        <IconPlus />
        {t('add-product', 'Add a product')}
      </Button>
    </div>
  );
};

export const useSubtotal = (control: Control<SaleValues>) => {
  const [branchId, lines] = useWatch({ control, name: ['branchId', 'lines'] });

  const asked = lines
    .filter((line) => line.productId && Number(line.quantity) > 0)
    .map((line) => ({ productId: line.productId, quantity: Number(line.quantity) }));

  const quote = useQuery({
    ...orpc.prices.quote.queryOptions({ input: { branchId, lines: asked } }),
    enabled: branchId !== '' && asked.length > 0,
  });

  return (quote.data?.data ?? []).reduce(
    (sum, line) => sum + Math.round(line.quantity * (line.unitPrice ?? 0)),
    0,
  );
};

export const SubtotalLine = ({ control }: { control: Control<SaleValues> }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();

  return (
    <p className="flex justify-between text-sm font-medium tabular-nums">
      <span>{t('subtotal', 'Subtotal')}</span>
      <span>{money(useSubtotal(control), CURRENCY)}</span>
    </p>
  );
};

export interface PayValues {
  cashAmount: string;
  cardAmount: string;
  mobileAmount: string;
  creditAmount: string;
  voucherCode: string;
}

export const NO_PAYMENT: PayValues = {
  cashAmount: '',
  cardAmount: '',
  mobileAmount: '',
  creditAmount: '',
  voucherCode: '',
};

const amountOf = (value: string) => (value === '' ? 0 : fromAmountInput(value, CURRENCY));

/** The till's payments; with none typed, the subtotal is taken in cash. */
export const paymentInput = (values: PayValues, subtotal: number) => {
  const amounts = {
    cashAmount: amountOf(values.cashAmount),
    cardAmount: amountOf(values.cardAmount),
    mobileAmount: amountOf(values.mobileAmount),
    creditAmount: amountOf(values.creditAmount),
  };

  const none = Object.values(amounts).every((amount) => amount === 0) && !values.voucherCode;

  return {
    ...amounts,
    cashAmount: none ? subtotal : amounts.cashAmount,
    voucherCode: values.voucherCode || null,
  };
};

export const PayFields = ({
  control,
  withCredit,
}: {
  control: Control<PayValues>;
  withCredit: boolean;
}) => {
  const { t } = useTranslation('retail');

  const amounts: [Exclude<keyof PayValues, 'voucherCode'>, string][] = [
    ['cashAmount', t('cash', 'Cash')],
    ['cardAmount', t('card', 'Card')],
    ['mobileAmount', t('mobile', 'Mobile')],
    ['creditAmount', t('credit', 'On credit')],
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {amounts
        .filter(([name]) => withCredit || name !== 'creditAmount')
        .map(([name, label]) => (
          <Field key={name} id={`till-${name}`} label={label}>
            <Controller
              control={control}
              name={name}
              render={({ field }) => (
                <Input
                  id={`till-${name}`}
                  type="number"
                  min={0}
                  step={amountStep(CURRENCY)}
                  className="text-right"
                  {...field}
                />
              )}
            />
          </Field>
        ))}
      <Field id="till-voucher" label={t('voucher-code', 'Gift voucher')}>
        <Controller
          control={control}
          name="voucherCode"
          render={({ field }) => <Input id="till-voucher" {...field} />}
        />
      </Field>
    </div>
  );
};
