import { IconBox, IconBuildingFactory, IconWeight } from '@tabler/icons-react';
import { Input, PanelFormRow, SelectCompany, Switch } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import type { ProductValues } from './ProductForm.tsx';
import type { Product } from './useProducts.ts';

type SupplyValues = Pick<
  ProductValues,
  'weightGrams' | 'packSize' | 'supplierId' | 'alcohol' | 'tracksLots'
>;

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

export const supplyOf = (product?: Product): SupplyValues => ({
  weightGrams: product?.weightGrams ?? '',
  packSize: product?.packSize ?? '',
  supplierId: product?.supplierId ?? '',
  alcohol: product?.alcohol ?? false,
  tracksLots: product?.stockTracking === 'lot',
});

export const supplyInput = (values: SupplyValues) => ({
  weightGrams: values.weightGrams === '' ? null : values.weightGrams,
  packSize: values.packSize === '' ? null : values.packSize,
  supplierId: values.supplierId || null,
  alcohol: values.alcohol,
  stockTracking: values.tracksLots ? ('lot' as const) : ('none' as const),
});

const NumberRow = ({
  control,
  name,
  label,
  hint,
  icon,
}: {
  control: Control<ProductValues>;
  name: 'weightGrams' | 'packSize';
  label: string;
  hint: string;
  icon: typeof IconWeight;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <PanelFormRow label={label} icon={icon} hint={hint}>
        <Input.Number
          aria-label={label}
          className="text-right"
          value={field.value === '' ? undefined : field.value}
          onChange={(next) => field.onChange(next ?? '')}
        />
      </PanelFormRow>
    )}
  />
);

/** What the warehouse and the apps need of a product: its weight, box, supplier and licence. */
export const SupplyRows = ({ control }: { control: Control<ProductValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <NumberRow
        control={control}
        name="weightGrams"
        label={t('weight-grams', 'Weight, g')}
        hint={t('weight-grams-hint', 'One unit’s weight, for a truck’s load')}
        icon={IconWeight}
      />
      <NumberRow
        control={control}
        name="packSize"
        label={t('pack-size', 'Pieces in a box')}
        hint={t('pack-size-hint', 'Empty when sold singly')}
        icon={IconBox}
      />
      <Controller
        control={control}
        name="supplierId"
        render={({ field }) => (
          <PanelFormRow
            label={t('supplier', 'Supplier')}
            icon={IconBuildingFactory}
            hint={t('supplier-hint', 'Its brand reps sell it')}
          >
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-company', 'Pick a company')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="alcohol"
        render={({ field }) => (
          <div className="flex items-start gap-3">
            <Switch
              id="product-alcohol"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked)}
            />
            <label htmlFor="product-alcohol" className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('alcohol', 'Alcohol')}</span>
              <span className="text-sm text-muted-foreground">
                {t('alcohol-hint', 'Only a store with an alcohol licence buys it.')}
              </span>
            </label>
          </div>
        )}
      />
      <Controller
        control={control}
        name="tracksLots"
        render={({ field }) => (
          <div className="flex items-start gap-3">
            <Switch
              id="product-lots"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked)}
            />
            <label htmlFor="product-lots" className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('tracks-lots', 'Lots and expiry')}</span>
              <span className="text-sm text-muted-foreground">
                {t(
                  'tracks-lots-hint',
                  'Its goods come in with a lot number and expiry; sales take the first to expire.',
                )}
              </span>
            </label>
          </div>
        )}
      />
    </>
  );
};
