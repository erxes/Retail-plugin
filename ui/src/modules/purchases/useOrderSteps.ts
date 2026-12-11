import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { PURCHASE_ORDER_TYPE } from './usePurchaseOrders.ts';

export const useOrderSteps = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();

  const options = (done: string, leaves = false) => ({
    onSuccess: ({ id }: { id: string }) => {
      toast({ variant: 'success', description: done });

      if (leaves) dismiss({ contentType: PURCHASE_ORDER_TYPE, contentId: id });

      for (const queryKey of [
        orpc.purchaseOrders.key(),
        orpc.stockLevels.key(),
        orpc.dashboard.key(),
      ])
        void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  });

  const send = useMutation(
    orpc.purchaseOrders.send.mutationOptions(options(t('sent', 'Order sent'))),
  );

  const cancel = useMutation(
    orpc.purchaseOrders.cancel.mutationOptions(options(t('cancelled', 'Order cancelled'))),
  );

  const close = useMutation(
    orpc.purchaseOrders.close.mutationOptions(options(t('closed-short', 'Order closed'))),
  );

  const remove = useMutation(
    orpc.purchaseOrders.remove.mutationOptions(options(t('deleted', 'Draft deleted'), true)),
  );

  const ask = (message: string, run: () => void) => void confirm({ message }).then(run);

  return {
    send: (id: string) =>
      ask(t('send-confirm', 'Send it to the supplier? A sent order stays as it is.'), () =>
        send.mutate({ id }),
      ),
    cancel: (id: string) =>
      ask(t('cancel-confirm', 'Cancel this order?'), () => cancel.mutate({ id })),
    close: (id: string) =>
      ask(
        t(
          'close-confirm',
          'Close the order with what has arrived? The rest will not be waited for.',
        ),
        () => close.mutate({ id }),
      ),
    remove: (id: string) =>
      ask(t('delete-confirm', 'Delete this draft?'), () => remove.mutate({ id })),
    pending: send.isPending || cancel.isPending || close.isPending || remove.isPending,
  };
};
