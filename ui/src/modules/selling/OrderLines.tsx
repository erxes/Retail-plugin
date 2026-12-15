import { IconPlus, IconTrash } from '@tabler/icons-react';
import {
  amountStep,
  Button,
  fromAmountInput,
  Input,
  PanelSection,
  ProductsInline,
  SelectProduct,
  toAmountInput,
  useMoney,
} from 'erxes-ui';
import { Controller, type Control, useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { productQueries } from '@/products/productQueries.ts';
import type { OrderValues } from './OrderForm.tsx';
import { type Order } from './useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';

export interface LineValues {
  productId: string;
  quantity: number | '';
  discount: string;
}

export const EMPTY_LINE: LineValues = { productId: '', quantity: 1, discount: '' };

export const linesOf = (order?: Order): LineValues[] =>
  order
    ? order.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        discount: line.discount ? toAmountInput(line.discount, order.currency) : '',
      }))
    : [EMPTY_LINE];

export const linesInput = (lines: LineValues[]) =>
  lines
    .filter((line) => line.productId && Number(line.quantity) > 0)
    .map((line) => ({
      productId: line.productId,
      quantity: Number(line.quantity),
      discount: line.discount === '' ? 0 : fromAmountInput(line.discount, CURRENCY),
    }));

const LineRow = ({
  control,
  index,
  onRemove,
}: {
  control: Control<OrderValues>;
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
            onValueChange={(value) => field.onChange(typeof value === 'string' ? value : '')}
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
            placeholder={t('quantity', 'Quantity')}
            className="w-20 text-right"
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        )}
      />
      <Controller
        control={control}
        name={`lines.${index}.discount`}
        render={({ field }) => (
          <Input
            type="number"
            min={0}
            step={amountStep(CURRENCY)}
            aria-label={t('discount', 'Discount')}
            placeholder={t('discount', 'Discount')}
            className="w-24 text-right"
            {...field}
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

export const OrderLinesEditor = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  return (
    <PanelSection title={t('products', 'Products')}>
      <div className="flex flex-col gap-3">
        {fields.map((field, index) => (
          <LineRow key={field.id} control={control} index={index} onRemove={() => remove(index)} />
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
    </PanelSection>
  );
};

export const OrderLinesView = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();

  const totals: [string, number][] = [
    [t('subtotal', 'Subtotal'), order.subtotal],
    [t('coupon', 'Coupon'), -order.couponDiscount],
    [t('points', 'Points'), -order.pointsDiscount],
  ];

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col divide-y text-xs">
        {order.lines.map((line) => (
          <li key={line.id} className="flex items-center gap-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <ProductsInline
                productIds={[line.productId]}
                productQueries={productQueries}
                className="min-w-0"
              />
              <span className="text-muted-foreground tabular-nums">
                {line.quantity} × {money(line.unitPrice, order.currency)}
                {line.requestedQuantity !== line.quantity && (
                  <span className="text-destructive">
                    {' · '}
                    {t('asked', { asked: line.requestedQuantity, defaultValue: 'Asked {{asked}}' })}
                  </span>
                )}
              </span>
            </span>
            <span className="w-28 shrink-0 text-right font-medium tabular-nums">
              {money(line.amount, order.currency)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 py-2 text-xs tabular-nums">
        {totals
          .filter(([, amount]) => amount !== 0)
          .map(([label, amount]) => (
            <div key={label} className="flex justify-between text-muted-foreground">
              <dt>{label}</dt>
              <dd>{money(amount, order.currency)}</dd>
            </div>
          ))}
        <div className="flex justify-between font-medium">
          <dt>{t('total', 'Total')}</dt>
          <dd>{money(order.total, order.currency)}</dd>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <dt>{t('vat-inside', 'VAT inside')}</dt>
          <dd>{money(order.vat, order.currency)}</dd>
        </div>
      </dl>
    </PanelSection>
  );
};
