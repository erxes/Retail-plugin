import { PanelSection, Select, useMoney } from 'erxes-ui';
import type { InferClientInputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { type Control, Controller, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  type Return,
  type ReturnableLine,
  type ReturnReason,
  RETURN_REASONS,
  restocks,
  useReturnLabels,
} from './useReturns.ts';
import { CURRENCY } from '~/components/currency.ts';
import { ProductName, useProductsNamed } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';

type ReturnInput = InferClientInputs<Client>['returns']['create'];

export interface ReturnLineValues {
  orderLineId: string;
  quantity: number | '';
  reason: ReturnReason;
}

export type ReturnValues = Required<Pick<ReturnInput, 'refundMethod' | 'note'>> & {
  lines: ReturnLineValues[];
};

export const lineValuesOf = (returnable: ReturnableLine[], existing?: Return) =>
  returnable.map((line) => {
    const taken = existing?.lines.find((one) => one.orderLineId === line.orderLineId);

    return {
      orderLineId: line.orderLineId,
      quantity: taken?.quantity ?? '',
      reason: taken?.reason ?? 'unwanted',
    } satisfies ReturnLineValues;
  });

export const linesInput = (lines: ReturnLineValues[]) =>
  lines
    .filter((line) => Number(line.quantity) > 0)
    .map((line) => ({
      orderLineId: line.orderLineId,
      quantity: Number(line.quantity),
      reason: line.reason,
    }));

const ReasonSelect = ({
  value,
  onChange,
}: {
  value: ReturnReason;
  onChange: (reason: ReturnReason) => void;
}) => {
  const { t } = useTranslation('retail');
  const { reasons } = useReturnLabels();

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const reason = RETURN_REASONS.find((option) => option === next);

        if (reason) onChange(reason);
      }}
    >
      <Select.Trigger aria-label={t('reason', 'Reason')} className="w-44">
        <Select.Value>{reasons[value]}</Select.Value>
      </Select.Trigger>
      <Select.Content>
        {RETURN_REASONS.map((reason) => (
          <Select.Item key={reason} value={reason}>
            {reasons[reason]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const EditorRow = ({
  control,
  index,
  line,
}: {
  control: Control<ReturnValues>;
  index: number;
  line: ReturnableLine;
}) => {
  const { t } = useTranslation('retail');
  const quantityText = useQuantityText();
  const { byId, loading } = useProductsNamed([line.productId]);
  const product = byId.get(line.productId);
  const counted = product ?? { unit: 'pcs', packSize: null };
  const left = line.quantity - line.returned;
  const reason = useWatch({ control, name: `lines.${index}.reason` });

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-2">
      <div className="flex items-start justify-between gap-2 text-xs">
        <ProductName name={product?.name} code={product?.code} loading={loading} />
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {t('left-to-return', {
            left: quantityText(left, counted),
            defaultValue: '{{left}} may come back',
          })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Controller
          control={control}
          name={`lines.${index}.quantity`}
          rules={{ max: left }}
          render={({ field, fieldState }) => (
            <QuantityInput
              // Boxes and pieces are told apart once the product is known.
              key={product?.id}
              value={field.value}
              onChange={field.onChange}
              counted={counted}
              label={t('quantity', 'Quantity')}
              disabled={left <= 0}
              invalid={fieldState.invalid}
            />
          )}
        />
        <Controller
          control={control}
          name={`lines.${index}.reason`}
          render={({ field }) => <ReasonSelect value={field.value} onChange={field.onChange} />}
        />
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {restocks(reason)
            ? t('goes-to-stock', 'Back into stock')
            : t('stays-out-of-stock', 'Not stocked again')}
        </span>
      </div>
    </li>
  );
};

export const ReturnLinesEditor = ({
  control,
  returnable,
}: {
  control: Control<ReturnValues>;
  returnable: ReturnableLine[];
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const lines = useWatch({ control, name: 'lines' });

  const refund = returnable.reduce(
    (sum, line, index) => sum + line.unitRefund * Number(lines[index]?.quantity ?? 0),
    0,
  );

  return (
    <PanelSection title={t('goods-back', 'Goods coming back')}>
      <ul className="flex flex-col gap-2">
        {returnable.map((line, index) => (
          <EditorRow key={line.orderLineId} control={control} index={index} line={line} />
        ))}
      </ul>
      <div className="flex justify-between py-2 text-xs font-medium tabular-nums">
        <span>{t('refund', 'Refund')}</span>
        <span>{money(Math.round(refund), CURRENCY)}</span>
      </div>
    </PanelSection>
  );
};

export const ReturnLinesView = ({ value }: { value: Return }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { reasons } = useReturnLabels();
  const quantityText = useQuantityText();
  const { byId, loading } = useProductsNamed(value.lines.map((line) => line.productId));

  return (
    <PanelSection title={t('goods-back', 'Goods coming back')}>
      <ul className="flex flex-col divide-y text-xs">
        {value.lines.map((line) => (
          <li key={line.id} className="flex items-start gap-3 py-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <ProductName
                name={byId.get(line.productId)?.name}
                code={byId.get(line.productId)?.code}
                loading={loading}
              />
              <span className="text-muted-foreground">
                {reasons[line.reason]} ·{' '}
                {line.restock
                  ? t('goes-to-stock', 'Back into stock')
                  : t('stays-out-of-stock', 'Not stocked again')}
              </span>
            </div>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {quantityText(
                line.quantity,
                byId.get(line.productId) ?? { unit: 'pcs', packSize: null },
              )}
            </span>
            <span className="w-28 text-right font-medium tabular-nums">
              {money(line.amount, CURRENCY)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between py-2 text-xs font-medium tabular-nums">
        <span>{t('refund', 'Refund')}</span>
        <span>{money(value.amount, CURRENCY)}</span>
      </div>
    </PanelSection>
  );
};
