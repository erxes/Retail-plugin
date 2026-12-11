import { IconCategory, IconHash, IconLabel } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Input, PanelFormLayout, PanelFormRow, SelectCategory } from 'erxes-ui';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { productQueries } from './productQueries.ts';
import type { ProductCategory } from './useProducts.ts';
import { useProductsRefresh } from './useProductSteps.ts';

interface CategoryValues {
  code: string;
  name: string;
  parentId: string;
}

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

export const CategoryForm = ({
  category,
  onSaved,
  onCancel,
}: {
  category?: ProductCategory;
  onSaved?: (category: ProductCategory) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useProductsRefresh();

  const form = useForm<CategoryValues>({
    defaultValues: {
      code: category?.code ?? '',
      name: category?.name ?? '',
      parentId: category?.parentId ?? '',
    },
  });

  const onSuccess = (saved: ProductCategory) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.productCategories.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.productCategories.update.mutationOptions({ onSuccess }));
  const { error, isPending } = category ? update : create;

  const save = form.handleSubmit(({ parentId, ...values }) => {
    const fields = { ...values, parentId: parentId || null };

    if (category) update.mutate({ id: category.id, ...fields });
    else create.mutate(fields);
  });

  const text = (name: 'code' | 'name', label: string, icon: typeof IconHash) => (
    <Controller
      control={form.control}
      name={name}
      rules={{ validate: (value) => value.trim() !== '' }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={label}
          icon={icon}
          required
          htmlFor={`category-${name}`}
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Input id={`category-${name}`} {...field} />
        </PanelFormRow>
      )}
    />
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={category ? t('save', 'Save') : t('add-category', 'Add category')}
      >
        {text('name', t('name', 'Name'), IconLabel)}
        {text('code', t('code', 'Code'), IconHash)}
        <Controller
          control={form.control}
          name="parentId"
          render={({ field }) => (
            <PanelFormRow label={t('parent-category', 'Under')} icon={IconCategory}>
              <SelectCategory.Field
                products={productQueries}
                value={field.value}
                onValueChange={(value) => field.onChange(pickedId(value))}
                placeholder={t('pick-category', 'Pick a category')}
              />
            </PanelFormRow>
          )}
        />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
