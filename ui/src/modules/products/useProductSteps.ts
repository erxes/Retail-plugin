import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { PRODUCT_CATEGORY_TYPE, PRODUCT_TYPE } from './useProducts.ts';

export const useProductsRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.products.key(), orpc.productCategories.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useProductSteps = () => {
  const { t } = useTranslation('retail');
  const { askDelete } = useAsk();
  const { dismiss } = useOpenRecord();
  const refresh = useProductsRefresh();

  const leaves = (contentType: string) => ({
    onSuccess: ({ id }: { id: string }) => {
      dismiss({ contentType, contentId: id });
      refresh();
    },
    onError,
  });

  const setStatus = useMutation(
    orpc.products.setStatus.mutationOptions({ onSuccess: refresh, onError }),
  );

  const remove = useMutation(orpc.products.remove.mutationOptions(leaves(PRODUCT_TYPE)));

  const removeCategory = useMutation(
    orpc.productCategories.remove.mutationOptions(leaves(PRODUCT_CATEGORY_TYPE)),
  );

  return {
    archive: (id: string) => setStatus.mutate({ id, status: 'archived' }),
    restore: (id: string) => setStatus.mutate({ id, status: 'active' }),
    remove: (id: string) =>
      askDelete(t('product-delete-confirm', 'Delete this product?'), () => remove.mutate({ id })),
    removeCategory: (id: string) =>
      askDelete(
        t('category-delete-confirm', 'Delete this category? Its products keep no category.'),
        () => removeCategory.mutate({ id }),
      ),
    pending: setStatus.isPending || remove.isPending || removeCategory.isPending,
  };
};
