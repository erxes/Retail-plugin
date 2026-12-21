import { IconTrash } from '@tabler/icons-react';
import { Button, Skeleton, Spinner, type TRecordDraftProps, type TRecordSlotProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { CategoryForm } from './CategoryForm.tsx';
import { useCategories } from './useProducts.ts';
import { useProductSteps } from './useProductSteps.ts';

const useCategory = (id: string) => {
  const categories = useCategories();

  return { ...categories, category: categories.data?.data.find((one) => one.id === id) };
};

export const CategoryNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <CategoryForm onSaved={(category) => onCreated(category.id)} onCancel={onCancel} />
);

export const CategoryTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { isPending, category } = useCategory(contentId);

  if (isPending) return <Skeleton className="h-4 w-32" />;

  return (
    <span className="truncate">{category?.name ?? t('category-gone', 'No such category')}</span>
  );
};

export const CategoryDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { isPending, error, category } = useCategory(contentId);

  if (isPending) return <Spinner area="lg" />;

  if (!category)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {error?.message ?? t('category-gone', 'No such category')}
      </p>
    );

  return (
    <CategoryForm
      key={`${category.id}:${category.name}:${category.code ?? ''}:${category.parentId ?? ''}`}
      category={category}
    />
  );
};

export const CategoryActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const steps = useProductSteps();
  const canManage = useCan()(PERMISSIONS.productManage);

  if (!canManage) return null;

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t('delete', 'Delete')}
      disabled={steps.pending}
      onClick={() => steps.removeCategory(contentId)}
    >
      <IconTrash />
    </Button>
  );
};
