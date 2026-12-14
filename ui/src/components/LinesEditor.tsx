import { productQueries } from '@/products/productQueries.ts';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { Button, DatePicker, Input, PanelSection, SelectProduct } from 'erxes-ui';
import {
  Controller,
  useFieldArray,
  useForm,
  type UseFormRegisterReturn,
  type UseFormReturn,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';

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

export const linesInput = ({ lines }: LinesValues) =>
  lines
    .filter((line) => line.productId)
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

export const LotFields = ({ lot, expiry }: { lot: UseFormRegisterReturn; expiry: Expiry }) => {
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
  quantityLabel: string;
  quantityRule: QuantityRule;
  withCost: boolean;
  withLot: boolean;
}

const ProductRow = ({
  index,
  form: { control },
  quantityLabel,
  quantityRule,
  withCost,
  onRemove,
}: Omit<EditorProps, 'withLot'> & { index: number; onRemove: () => void }) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex items-center gap-2">
      <Controller
        control={control}
        name={`lines.${index}.productId`}
        render={({ field: product }) => (
          <SelectProduct.Field
            products={productQueries}
            value={product.value}
            onValueChange={(value) => product.onChange(typeof value === 'string' ? value : '')}
            placeholder={t('pick-product', 'Pick a product')}
            className="min-w-0 flex-1"
          />
        )}
      />
      <Controller
        control={control}
        name={`lines.${index}.quantity`}
        rules={{
          validate: (value, { lines }) =>
            !lines[index]?.productId || quantityValid(quantityRule, value),
        }}
        render={({ field: quantity, fieldState }) => (
          <Input.Number
            scale={3}
            min={quantityRule === 'nonZero' ? undefined : 0}
            aria-invalid={fieldState.invalid}
            aria-label={quantityLabel}
            placeholder={quantityLabel}
            className="w-24 text-right"
            value={quantity.value === '' ? undefined : quantity.value}
            onChange={(next) => quantity.onChange(next ?? '')}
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
              aria-label={t('unit-cost', 'Unit cost')}
              placeholder={t('unit-cost', 'Unit cost')}
              className="w-28 text-right"
              value={cost.value === '' ? undefined : cost.value}
              onChange={(next) => cost.onChange(next ?? '')}
            />
          )}
        />
      )}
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

export const LinesEditor = (props: EditorProps) => {
  const { t } = useTranslation('retail');
  const { control, register } = props.form;
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  return (
    <PanelSection title={t('products', 'Products')}>
      <div className="flex flex-col gap-3">
        {fields.map((field, index) => (
          <div key={field.id} className="flex flex-col gap-1">
            <ProductRow {...props} index={index} onRemove={() => remove(index)} />
            {props.withLot && (
              <Controller
                control={control}
                name={`lines.${index}.expiresAt`}
                render={({ field: expiry }) => (
                  <LotFields lot={register(`lines.${index}.lotNumber`)} expiry={expiry} />
                )}
              />
            )}
          </div>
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
