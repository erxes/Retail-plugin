import {
  IconBarcode,
  IconCategory,
  IconCurrencyDollar,
  IconHash,
  IconLabel,
  IconNotes,
  IconReceiptTax,
  IconRuler,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectCategory,
  Switch,
  Textarea,
  toAmountInput,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { orpc } from '~/orpc.ts';
import { SupplyRows, supplyInput, supplyOf } from './SupplyRows.tsx';
import { productQueries } from './productQueries.ts';
import { PRODUCT_UNITS, type ProductUnit, UNIT_LABELS, unitOf } from './units.ts';
import type { Product } from './useProducts.ts';
import { useProductsRefresh } from './useProductSteps.ts';
import { CURRENCY } from '~/components/currency.ts';

export interface ProductValues {
  weightGrams: number | '';
  packSize: number | '';
  supplierId: string;
  alcohol: boolean;
  tracksLots: boolean;
  code: string;
  name: string;
  barcode: string;
  categoryId: string;
  unit: ProductUnit;
  price: string;
  classificationCode: string;
  cityTax: boolean;
  description: string;
}

const defaultsOf = (product?: Product): ProductValues => ({
  ...supplyOf(product),
  code: product?.code ?? '',
  name: product?.name ?? '',
  barcode: product?.barcode ?? '',
  categoryId: product?.categoryId ?? '',
  unit: unitOf(product?.unit ?? '') ?? 'pcs',
  price: product ? toAmountInput(product.price, product.currency) : '',
  classificationCode: product?.classificationCode ?? '',
  cityTax: product?.cityTax ?? false,
  description: product?.description ?? '',
});

const TaxRows = ({ control }: { control: Control<ProductValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <PanelFormRow
        label={t('classification-code', 'Classification code')}
        icon={IconReceiptTax}
        htmlFor="product-classification"
      >
        <Controller
          control={control}
          name="classificationCode"
          render={({ field }) => (
            <Input
              id="product-classification"
              inputMode="numeric"
              pattern="[0-9]{7}"
              maxLength={7}
              placeholder={t(
                'classification-code-hint',
                '7 digits; the eBarimt setting’s if empty',
              )}
              {...field}
            />
          )}
        />
      </PanelFormRow>
      <Controller
        control={control}
        name="cityTax"
        render={({ field }) => (
          <div className="flex items-start gap-3">
            <Switch
              id="product-city-tax"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked)}
            />
            <label htmlFor="product-city-tax" className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('city-tax', 'City tax')}</span>
              <span className="text-sm text-muted-foreground">
                {t('city-tax-hint', 'Alcohol and tobacco carry city tax on their eBarimt receipt.')}
              </span>
            </label>
          </div>
        )}
      />
    </>
  );
};

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const NameRows = ({
  control,
  moreBarcodes = [],
}: {
  control: Control<ProductValues>;
  moreBarcodes?: string[];
}) => {
  const { t } = useTranslation('retail');

  const text = (name: 'code' | 'name', label: string, icon: typeof IconHash) => (
    <Controller
      control={control}
      name={name}
      rules={{ validate: (value) => value.trim() !== '' }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={label}
          icon={icon}
          required
          htmlFor={`product-${name}`}
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Input id={`product-${name}`} {...field} />
        </PanelFormRow>
      )}
    />
  );

  return (
    <>
      {text('name', t('name', 'Name'), IconLabel)}
      {text('code', t('code', 'Code'), IconHash)}
      <PanelFormRow
        label={t('barcode', 'Barcode')}
        icon={IconBarcode}
        htmlFor="product-barcode"
        hint={
          moreBarcodes.length
            ? t('more-barcodes', {
                list: moreBarcodes.join(', '),
                defaultValue: 'Also sold under {{list}}',
              })
            : undefined
        }
      >
        <Controller
          control={control}
          name="barcode"
          render={({ field }) => <Input id="product-barcode" {...field} />}
        />
      </PanelFormRow>
    </>
  );
};

const SaleRows = ({ control }: { control: Control<ProductValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="categoryId"
        render={({ field }) => (
          <PanelFormRow label={t('category', 'Category')} icon={IconCategory}>
            <SelectCategory.Field
              products={productQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-category', 'Pick a category')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="unit"
        render={({ field }) => (
          <PanelFormRow label={t('unit', 'Unit')} icon={IconRuler}>
            <Select
              value={field.value}
              onValueChange={(next) => {
                const unit = PRODUCT_UNITS.find((one) => one === next);

                if (unit) field.onChange(unit);
              }}
            >
              <Select.Trigger aria-label={t('unit', 'Unit')}>
                <Select.Value>{t(...UNIT_LABELS[field.value])}</Select.Value>
              </Select.Trigger>
              <Select.Content>
                {PRODUCT_UNITS.map((unit) => (
                  <Select.Item key={unit} value={unit}>
                    {t(...UNIT_LABELS[unit])}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </PanelFormRow>
        )}
      />
      <PanelFormRow label={t('price', 'Price')} icon={IconCurrencyDollar} htmlFor="product-price">
        <Controller
          control={control}
          name="price"
          render={({ field }) => (
            <Input
              id="product-price"
              type="number"
              min={0}
              step={amountStep(CURRENCY)}
              {...field}
            />
          )}
        />
      </PanelFormRow>
      <TaxRows control={control} />
      <PanelFormRow
        label={t('description', 'Description')}
        icon={IconNotes}
        htmlFor="product-description"
      >
        <Controller
          control={control}
          name="description"
          render={({ field }) => <Textarea id="product-description" {...field} />}
        />
      </PanelFormRow>
    </>
  );
};

export const ProductForm = ({
  product,
  before,
  onSaved,
  onCancel,
}: {
  product?: Product;
  before?: ReactNode;
  onSaved?: (product: Product) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useProductsRefresh();
  const form = useForm<ProductValues>({ defaultValues: defaultsOf(product) });

  const onSuccess = (saved: Product) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.products.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.products.update.mutationOptions({ onSuccess }));
  const { error, isPending } = product ? update : create;

  const save = form.handleSubmit(
    ({ barcode, categoryId, price, classificationCode, tracksLots: _tracksLots, ...values }) => {
      const fields = {
        ...values,
        ...supplyInput({ ...values, tracksLots: _tracksLots }),
        barcode: barcode || null,
        classificationCode: classificationCode.trim() || null,
        categoryId: categoryId || null,
        price: price === '' ? 0 : fromAmountInput(price, product?.currency ?? CURRENCY),
      };

      if (product) update.mutate({ id: product.id, ...fields });
      else create.mutate(fields);
    },
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={product ? t('save', 'Save') : t('add-product', 'Add product')}
      >
        {before}
        <NameRows control={form.control} moreBarcodes={product?.moreBarcodes} />
        <SaleRows control={form.control} />
        <SupplyRows control={form.control} />
        <FormError error={error} />
      </PanelFormLayout>
    </form>
  );
};
