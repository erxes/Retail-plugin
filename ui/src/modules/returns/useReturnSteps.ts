import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { RETURN_TYPE, useReturnRefresh } from './useReturns.ts';

export const useReturnSteps = () => {
  const { t } = useTranslation('retail');
  const refresh = useReturnRefresh();
  const { confirm } = useConfirm();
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

  const ask = (message: string, run: () => void) => void confirm({ message }).then(run);

  return {
    approve: (id: string) => approve.mutate({ id }),
    receive: (id: string) =>
      ask(
        t(
          'return-receive-confirm',
          'Receive the goods? Sellable ones go back into stock and the refund is recorded.',
        ),
        () => receive.mutate({ id }),
      ),
    reject,
    remove: (id: string) =>
      ask(t('return-delete-confirm', 'Delete this return request?'), () => remove.mutate({ id })),
    pending: approve.isPending || receive.isPending || reject.isPending || remove.isPending,
  };
};
