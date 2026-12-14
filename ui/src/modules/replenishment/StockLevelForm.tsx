import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { productQueries } from '@/products/productQueries.ts';
import {
  IconArrowBarToDown,
  IconArrowBarToUp,
  IconBox,
  IconBuilding,
  IconBuildingStore,
  IconTruck,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  SelectBranches,
  SelectCompany,
  SelectProduct,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import type { StockLevel } from './useStockLevels.ts';

interface LevelValues {
  productId: string;
  branchId: string;
  minQuantity: number | '';
  maxQuantity: number | '';
  supplierId: string;
  sourceBranchId: string;
}

const defaultsOf = (level?: StockLevel): LevelValues => ({
  productId: level?.productId ?? '',
  branchId: level?.branchId ?? '',
  minQuantity: level?.minQuantity ?? '',
  maxQuantity: level?.maxQuantity ?? '',
  supplierId: level?.supplierId ?? '',
  sourceBranchId: level?.sourceBranchId ?? '',
});

const pickedId = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

const WhatRows = ({ control, fixed }: { control: Control<LevelValues>; fixed: boolean }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="productId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('product', 'Product')}
            icon={IconBox}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <SelectProduct.Field
              products={productQueries}
              value={field.value}
              disabled={fixed}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-product', 'Pick a product')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="branchId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('branch', 'Branch')}
            icon={IconBuildingStore}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              disabled={fixed}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-branch', 'Pick a branch')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const RuleRows = ({ control }: { control: Control<LevelValues> }) => {
  const { t } = useTranslation('retail');

  const quantity = (name: 'minQuantity' | 'maxQuantity', label: string, icon: typeof IconBox) => (
    <Controller
      control={control}
      name={name}
      rules={{ required: true }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={label}
          icon={icon}
          required
          htmlFor={`stock-level-${name}`}
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Input.Number
            id={`stock-level-${name}`}
            min={0}
            scale={3}
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        </PanelFormRow>
      )}
    />
  );

  return (
    <>
      {quantity('minQuantity', t('min-quantity', 'Minimum'), IconArrowBarToDown)}
      {quantity('maxQuantity', t('max-quantity', 'Reorder up to'), IconArrowBarToUp)}
      <Controller
        control={control}
        name="supplierId"
        render={({ field }) => (
          <PanelFormRow
            label={t('supplier', 'Supplier')}
            icon={IconBuilding}
            hint={t('supplier-hint', 'Reorders go to this supplier.')}
          >
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-supplier', 'Pick a supplier')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="sourceBranchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('gets-goods-from', 'Gets goods from')}
            icon={IconTruck}
            hint={t(
              'rule-source-hint',
              'Set: a transfer from that place instead of a purchase order',
            )}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-branch', 'Pick a branch')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

export const StockLevelForm = ({
  level,
  before,
  onSaved,
  onCancel,
}: {
  level?: StockLevel;
  before?: ReactNode;
  onSaved?: (level: StockLevel) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const form = useForm<LevelValues>({ defaultValues: defaultsOf(level) });

  const set = useMutation(
    orpc.stockLevels.set.mutationOptions({
      onSuccess: (saved) => {
        void queryClient.invalidateQueries({ queryKey: orpc.stockLevels.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });
        onSaved?.(saved);
      },
    }),
  );

  const save = form.handleSubmit((values) =>
    set.mutate({
      ...values,
      minQuantity: Number(values.minQuantity),
      maxQuantity: Number(values.maxQuantity),
      supplierId: values.supplierId || null,
      sourceBranchId: values.sourceBranchId || null,
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={set.isPending}
        saveLabel={level ? t('save', 'Save') : t('add-rule', 'Add rule')}
      >
        {before}
        <WhatRows control={form.control} fixed={Boolean(level)} />
        <RuleRows control={form.control} />
        {set.error && (
          <p role="alert" className="text-xs text-destructive">
            {set.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
