import { IconPlus } from '@tabler/icons-react';
import { Button, DatePicker, Input, PanelSection } from 'erxes-ui';
import {
  Controller,
  useFieldArray,
  useForm,
  type UseFormRegisterReturn,
  type UseFormReturn,
  useWatch,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { LineProduct, useProductsNamed } from '~/components/products.tsx';
import { QuantityInput, useUnitWord } from '~/components/quantity.tsx';

interface LineValues {
  productId: string;
  quantity: number | '';
  unitCost: number | '';
  lotNumber: string;
  expiresAt: Date | null;
}

interface LinesValues {
  lines: LineValues[];
}

const EMPTY_LINE: LineValues = {
  productId: '',
  quantity: '',
  unitCost: '',
  lotNumber: '',
  expiresAt: null,
};

export const useLinesForm = (
  lines: {
    productId: string;
    quantity: number;
    unitCost: number;
    lotNumber?: string | null;
    expiresAt?: Date | null;
  }[] = [],
) =>
  useForm<LinesValues>({
    defaultValues: {
      lines: lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        unitCost: line.unitCost || '',
        lotNumber: line.lotNumber ?? '',
        expiresAt: line.expiresAt ?? null,
      })),
    },
  });

/** A line left as it came is no line; one half filled is not saved without a word. */
const isEmpty = (line: LineValues | undefined) =>
  !line ||
  (!line.productId && line.quantity === '' && line.unitCost === '' && !line.lotNumber.trim());

export const linesInput = ({ lines }: LinesValues) =>
  lines
    .filter((line) => !isEmpty(line))
    .map((line) => ({
      productId: line.productId,
      quantity: Number(line.quantity),
      unitCost: Number(line.unitCost) || 0,
      lotNumber: line.lotNumber.trim() || null,
      expiresAt: line.expiresAt,
    }));

interface Expiry {
  value: Date | null;
  onChange: (day: Date | null) => void;
}

const LotFields = ({ lot, expiry }: { lot: UseFormRegisterReturn; expiry: Expiry }) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={t('lot-number', 'Lot number')}
        placeholder={t('lot-number', 'Lot number')}
        className="min-w-40 flex-1"
        {...lot}
      />
      <DatePicker
        mode="single"
        className="min-w-40 flex-1"
        aria-label={t('expires-on', 'Expires on')}
        placeholder={t('expires-on', 'Expires on')}
        value={expiry.value ?? undefined}
        onChange={(day) => expiry.onChange(day instanceof Date ? day : null)}
      />
    </div>
  );
};

export type QuantityRule = 'positive' | 'zeroOrMore' | 'nonZero';

const QUANTITY_OK: Record<QuantityRule, (value: number) => boolean> = {
  positive: (value) => value > 0,
  zeroOrMore: (value) => value >= 0,
  nonZero: (value) => value !== 0,
};

const quantityValid = (rule: QuantityRule, value: number | '') =>
  value !== '' && QUANTITY_OK[rule](value);

interface EditorProps {
  form: UseFormReturn<LinesValues>;
  /** The place the goods are at: the picker says what is free there. */
  placeId: string;
  quantityLabel: string;
  quantityRule: QuantityRule;
  withCost: boolean;
  withLot: boolean;
}

/** How many, counted as the product is, and what one of its unit cost. */
const LineNumbers = ({
  index,
  form: { control },
  quantityLabel,
  quantityRule,
  withCost,
}: Omit<EditorProps, 'withLot' | 'placeId'> & { index: number }) => {
  const { t } = useTranslation('retail');
  const wordOf = useUnitWord();
  const productId = useWatch({ control, name: `lines.${index}.productId` });
  const counted = useProductsNamed([productId]).byId.get(productId);

  const costLabel = t('cost-of-one', {
    unit: wordOf(counted?.unit ?? 'pcs'),
    defaultValue: 'Cost of 1 {{unit}}, ₮',
  });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Controller
        control={control}
        name={`lines.${index}.quantity`}
        rules={{
          validate: (value, { lines }) =>
            isEmpty(lines[index]) || quantityValid(quantityRule, value),
        }}
        render={({ field, fieldState }) => (
          <QuantityInput
            // The boxes and pieces typed belong to the product they were typed for.
            key={productId}
            value={field.value}
            onChange={field.onChange}
            counted={counted}
            label={quantityLabel}
            invalid={fieldState.invalid}
            negative={quantityRule === 'nonZero'}
          />
        )}
      />
      {withCost && (
        <Controller
          control={control}
          name={`lines.${index}.unitCost`}
          render={({ field: cost }) => (
            <Input.Number
              min={0}
              aria-label={costLabel}
              placeholder={costLabel}
              className="w-40 text-right"
              value={cost.value === '' ? undefined : cost.value}
              onChange={(next) => cost.onChange(next ?? '')}
            />
          )}
        />
      )}
    </div>
  );
};

export const LinesEditor = (props: EditorProps) => {
  const { t } = useTranslation('retail');
  const { control, register } = props.form;
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col gap-2">
        {fields.map((field, index) => (
          <li key={field.id} className="flex flex-col gap-2 rounded-lg border p-2">
            <Controller
              control={control}
              name={`lines.${index}.productId`}
              rules={{ validate: (value, { lines }) => value !== '' || isEmpty(lines[index]) }}
              render={({ field: product, fieldState }) => (
                <LineProduct
                  value={product.value}
                  onValueChange={product.onChange}
                  placeId={props.placeId}
                  invalid={fieldState.invalid}
                  onRemove={() => remove(index)}
                />
              )}
            />
            <LineNumbers {...props} index={index} />
            {props.withLot && (
              <Controller
                control={control}
                name={`lines.${index}.expiresAt`}
                render={({ field: expiry }) => (
                  <LotFields lot={register(`lines.${index}.lotNumber`)} expiry={expiry} />
                )}
              />
            )}
          </li>
        ))}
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
    </PanelSection>
  );
};
