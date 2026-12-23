import { isDefinedError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { STOCK_DOCUMENT_TYPE } from './useStockDocuments.ts';

export const useDocumentSteps = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const { ask, askDelete } = useAsk();
  const { dismiss } = useOpenRecord();

  const refresh = () =>
    Promise.all(
      [orpc.stockDocuments.key(), orpc.stock.key(), orpc.dashboard.key()].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );

  const post = useMutation(
    orpc.stockDocuments.post.mutationOptions({
      onSuccess: () => {
        toast({ variant: 'success', description: t('posted', 'Posted to the ledger') });
        void refresh();
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          description:
            isDefinedError(error) && error.code === 'INSUFFICIENT_STOCK'
              ? t('not-enough', 'Not enough stock for {{count}} products', {
                  count: error.data.shortages.length,
                })
              : error.message,
        }),
    }),
  );

  const remove = useMutation(
    orpc.stockDocuments.remove.mutationOptions({
      onSuccess: ({ id }) => {
        toast({ variant: 'success', description: t('deleted', 'Draft deleted') });
        dismiss({ contentType: STOCK_DOCUMENT_TYPE, contentId: id });
        void refresh();
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return {
    post: (id: string) =>
      ask(
        {
          message: t(
            'post-confirm',
            'Post it? A posted document changes stock and stays as it is.',
          ),
          act: t('post', 'Post'),
        },
        () => post.mutate({ id }),
      ),
    remove: (id: string) =>
      askDelete(t('delete-confirm', 'Delete this draft?'), () => remove.mutate({ id })),
    pending: post.isPending || remove.isPending,
  };
};
