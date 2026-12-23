import { useMutation } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { RETURN_TYPE, useReturnRefresh } from './useReturns.ts';

export const useReturnSteps = () => {
  const { t } = useTranslation('retail');
  const refresh = useReturnRefresh();
  const { ask, askDelete } = useAsk();
  const { dismiss } = useOpenRecord();

  const options = (done: string, leaves = false) => ({
    onSuccess: ({ id }: { id: string }) => {
      toast({ variant: 'success', description: done });

      if (leaves) dismiss({ contentType: RETURN_TYPE, contentId: id });

      refresh();
    },
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  });

  const approve = useMutation(
    orpc.returns.approve.mutationOptions(options(t('return-approved-done', 'Return approved'))),
  );

  const receive = useMutation(
    orpc.returns.receive.mutationOptions(options(t('return-received-done', 'Goods received'))),
  );

  const reject = useMutation(
    orpc.returns.reject.mutationOptions(options(t('return-rejected-done', 'Return rejected'))),
  );

  const remove = useMutation(
    orpc.returns.remove.mutationOptions(options(t('deleted', 'Deleted'), true)),
  );

  return {
    approve: (id: string) => approve.mutate({ id }),
    receive: (id: string) =>
      ask(
        {
          message: t(
            'return-receive-confirm',
            'Settle the return? The refund, points and receipt are set right now; a keeper counts the goods in next.',
          ),
          act: t('settle-return', 'Settle'),
        },
        () => receive.mutate({ id }),
      ),
    reject,
    remove: (id: string) =>
      askDelete(t('return-delete-confirm', 'Delete this return request?'), () =>
        remove.mutate({ id }),
      ),
    pending: approve.isPending || receive.isPending || reject.isPending || remove.isPending,
  };
};
