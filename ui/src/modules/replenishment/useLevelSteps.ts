import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { STOCK_LEVEL_TYPE } from './useStockLevels.ts';

export const useLevelSteps = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();

  const remove = useMutation(
    orpc.stockLevels.remove.mutationOptions({
      onSuccess: ({ id }) => {
        toast({ variant: 'success', description: t('rule-deleted', 'Rule deleted') });
        dismiss({ contentType: STOCK_LEVEL_TYPE, contentId: id });
        void queryClient.invalidateQueries({ queryKey: orpc.stockLevels.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return {
    remove: (id: string) =>
      void confirm({ message: t('rule-delete-confirm', 'Delete this reorder rule?') }).then(() =>
        remove.mutate({ id }),
      ),
    pending: remove.isPending,
  };
};
