import { IconPlus } from '@tabler/icons-react';
import { amountStep, Button, Input, PanelSection, useMoney } from 'erxes-ui';
import { type Control, Controller, useFieldArray, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '~/components/currency.ts';
import { LineProduct, useProductsNamed } from '~/components/products.tsx';
import { type Counted, QuantityInput, useQuantityText } from '~/components/quantity.tsx';
import type { OrderValues } from './OrderForm.tsx';
import { EMPTY_LINE, isEmpty, type LineValues } from './orderLineValues.ts';
import { useFree, usePriced } from './useLinePrices.ts';
import type { Order } from './useOrders.ts';

/** How many, counted as the product is, and the discount off the line. */
const LineNumbers = ({
  control,
  index,
  productId,
  counted,
  priced,
}: {
  control: Control<OrderValues>;
  index: number;
  productId: string;
  counted: Counted | undefined;
  priced: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Controller
        control={control}
        name={`lines.${index}.quantity`}
        rules={{ validate: (value, { lines }) => Number(value) > 0 || isEmpty(lines[index]) }}
        render={({ field, fieldState }) => (
          <QuantityInput
            // The boxes and pieces typed belong to the product they were typed for.
            key={productId}
            value={field.value}
            onChange={field.onChange}
            counted={counted}
            label={t('quantity', 'Quantity')}
            invalid={fieldState.invalid}
          />
        )}
      />
      {priced && (
        <Controller
          control={control}
          name={`lines.${index}.discount`}
          render={({ field }) => (
            <Input
              type="number"
              min={0}
              step={amountStep(CURRENCY)}
              aria-label={t('line-discount', 'Discount, ₮')}
              placeholder={t('line-discount', 'Discount, ₮')}
              className="w-36 text-right"
              {...field}
            />
          )}
        />
      )}
    </div>
  );
};

/** What is free of the line's product here, and what the line comes to. */
const LineSums = ({
  quantity,
  counted,
  free,
  unitPrice,
  amount,
  priced,
}: {
  quantity: number;
  counted: Counted;
  free: number | undefined;
  unitPrice: number | null | undefined;
  amount: number | null;
  priced: boolean;
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const quantityText = useQuantityText();
  const left = Math.max(free ?? 0, 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs tabular-nums">
      <span className={quantity > left ? 'text-destructive' : 'text-muted-foreground'}>
        {free !== undefined &&
          (quantity > left
            ? t('only-free', {
                free: quantityText(left, counted),
                defaultValue: 'Only {{free}} free here',
              })
            : t('free-here', {
                free: quantityText(left, counted),
                defaultValue: '{{free}} free',
              }))}
      </span>
      {priced && unitPrice === null && (
        <span className="text-destructive">{t('no-price', 'No price')}</span>
      )}
      {priced && unitPrice !== null && unitPrice !== undefined && (
        <span>
          <span className="text-muted-foreground">× {money(unitPrice, CURRENCY)}</span>
          {amount !== null && <span className="font-medium"> = {money(amount, CURRENCY)}</span>}
        </span>
      )}
    </div>
  );
};

const LineRow = ({
  control,
  index,
  line,
  placeId,
  priced,
  onRemove,
  ...sums
}: {
  control: Control<OrderValues>;
  index: number;
  line: LineValues;
  placeId: string;
  /** A transfer moves goods and prices nothing. */
  priced: boolean;
  free: number | undefined;
  unitPrice: number | null | undefined;
  amount: number | null;
  onRemove: () => void;
}) => {
  const { productId } = line;
  const counted = useProductsNamed([productId]).byId.get(productId);

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-2">
      <Controller
        control={control}
        name={`lines.${index}.productId`}
        rules={{ validate: (value, { lines }) => value !== '' || isEmpty(lines[index]) }}
        render={({ field, fieldState }) => (
          <LineProduct
            value={field.value}
            onValueChange={field.onChange}
            placeId={placeId}
            invalid={fieldState.invalid}
            onRemove={onRemove}
          />
        )}
      />
      <LineNumbers
        control={control}
        index={index}
        productId={productId}
        counted={counted}
        priced={priced}
      />
      {counted && (
        <LineSums quantity={Number(line.quantity)} counted={counted} priced={priced} {...sums} />
      )}
    </li>
  );
};

/** The order's lines as they are typed, each priced and checked against the place's stock. */
export const OrderLinesEditor = ({
  control,
  order,
  priced,
}: {
  control: Control<OrderValues>;
  order?: Order;
  priced: boolean;
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const [lines, branchId, couponCode, points] = useWatch({
    control,
    name: ['lines', 'branchId', 'couponCode', 'pointsSpent'],
  });

  const { priceOf, amounts, total } = usePriced(branchId, priced ? lines : []);

  const free = useFree(
    branchId,
    lines.map((line) => line.productId),
    order,
  );

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col gap-2">
        {fields.map((field, index) => {
          const line = lines[index] ?? EMPTY_LINE;

          return (
            <LineRow
              key={field.id}
              control={control}
              index={index}
              line={line}
              placeId={branchId}
              free={free.get(line.productId)}
              unitPrice={priceOf.get(line.productId)}
              amount={amounts[index] ?? null}
              priced={priced}
              onRemove={() => remove(index)}
            />
          );
        })}
      </ul>
      <Button
        type="button"
        variant="secondary"
        className="mt-2 self-start"
        onClick={() => append(EMPTY_LINE)}
      >
        <IconPlus />
        {t('add-product', 'Add a product')}
      </Button>
      {priced && total > 0 && (
        <div className="mt-2 flex flex-col gap-0.5 border-t pt-2 text-sm tabular-nums">
          <span className="flex justify-between font-semibold">
            <span>{t('total', 'Total')}</span>
            <span>{money(total, CURRENCY)}</span>
          </span>
          {(couponCode !== '' || Number(points) > 0) && (
            <span className="text-xs text-muted-foreground">
              {t(
                'before-discounts',
                'Before the coupon and points: they come off once it is saved',
              )}
            </span>
          )}
        </div>
      )}
    </PanelSection>
  );
};
