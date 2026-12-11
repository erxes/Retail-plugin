import { productQueries } from '@/products/productQueries.ts';
import { Input, ProductsInline, Select, useFormat } from 'erxes-ui';
import { Controller, type UseFormReturn, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { LotFields } from '~/components/LinesEditor.tsx';
import type { PurchaseOrder } from './usePurchaseOrders.ts';

export type RejectReason = PurchaseOrder['rejections'][number]['reason'];

const REJECT_REASONS: RejectReason[] = ['damaged', 'expired', 'wrong_item', 'other'];

export interface DeliveryValues {
  receivedAt: Date;
  extraCost: number | '';
  note: string;
  lines: {
    productId: string;
    quantity: number | '';
    rejected: number | '';
    rejectReason: RejectReason | '';
    lotNumber: string;
    expiresAt: Date | null;
  }[];
}

export const outstandingOf = (order: PurchaseOrder) =>
  order.lines
    .filter((line) => line.receivedQuantity < line.quantity)
    .map((line) => ({ ...line, outstanding: line.quantity - line.receivedQuantity }));

export type Outstanding = ReturnType<typeof outstandingOf>;

export const useRejectReasons = (): Record<RejectReason, string> => {
  const { t } = useTranslation('retail');

  return {
    damaged: t('reject-damaged', 'Damaged'),
    expired: t('reject-expired', 'Expired'),
    wrong_item: t('reject-wrong-item', 'Wrong item'),
    other: t('reject-other', 'Other'),
  };
};

const ReasonSelect = ({
  value,
  onChange,
}: {
  value: RejectReason | '';
  onChange: (next: RejectReason) => void;
}) => {
  const { t } = useTranslation('retail');
  const reasons = useRejectReasons();

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const reason = REJECT_REASONS.find((one) => one === next);

        if (reason) onChange(reason);
      }}
    >
      <Select.Trigger className="h-8 w-40" aria-label={t('reject-reason', 'Why turned away')}>
        <Select.Value>
          {value ? reasons[value] : t('reject-reason', 'Why turned away')}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        {REJECT_REASONS.map((reason) => (
          <Select.Item key={reason} value={reason}>
            {reasons[reason]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const Amount = ({
  form,
  name,
  label,
}: {
  form: UseFormReturn<DeliveryValues>;
  name: `lines.${number}.quantity` | `lines.${number}.rejected`;
  label: string;
}) => (
  <Controller
    control={form.control}
    name={name}
    render={({ field }) => (
      <Input.Number
        min={0}
        scale={3}
        aria-label={label}
        className="w-24 text-right"
        value={field.value === '' ? undefined : field.value}
        onChange={(next) => field.onChange(next ?? '')}
      />
    )}
  />
);

const DeliveryLine = ({
  line,
  index,
  form,
}: {
  line: Outstanding[number];
  index: number;
  form: UseFormReturn<DeliveryValues>;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const rejected = useWatch({ control: form.control, name: `lines.${index}.rejected` });

  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex items-center gap-3">
        <ProductsInline
          productIds={[line.productId]}
          productQueries={productQueries}
          className="min-w-0 flex-1"
        />
        <span className="text-muted-foreground tabular-nums">
          {t('to-come', 'To come')} {number(line.outstanding)}
        </span>
        <Amount form={form} name={`lines.${index}.quantity`} label={t('arrived', 'Arrived')} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-muted-foreground">{t('turned-away', 'Turned away')}</span>
        <Amount
          form={form}
          name={`lines.${index}.rejected`}
          label={t('turned-away', 'Turned away')}
        />
        {Number(rejected) > 0 && (
          <Controller
            control={form.control}
            name={`lines.${index}.rejectReason`}
            rules={{ required: t('reject-reason-required', 'Say why') }}
            render={({ field, fieldState }) => (
              <>
                <ReasonSelect value={field.value} onChange={field.onChange} />
                {fieldState.error && (
                  <span role="alert" className="text-destructive">
                    {fieldState.error.message}
                  </span>
                )}
              </>
            )}
          />
        )}
      </div>
      <Controller
        control={form.control}
        name={`lines.${index}.expiresAt`}
        render={({ field }) => (
          <LotFields lot={form.register(`lines.${index}.lotNumber`)} expiry={field} />
        )}
      />
    </li>
  );
};

export const DeliveryLines = ({
  outstanding,
  form,
}: {
  outstanding: Outstanding;
  form: UseFormReturn<DeliveryValues>;
}) => (
  <ul className="flex flex-col divide-y text-xs">
    {outstanding.map((line, index) => (
      <DeliveryLine key={line.id} line={line} index={index} form={form} />
    ))}
  </ul>
);
