import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { STORE_VISIT_TYPE } from './useVisits.tsx';

export const useVisitSteps = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();

  const options = (leaves = false) => ({
    onSuccess: ({ id }: { id: string }) => {
      if (leaves) dismiss({ contentType: STORE_VISIT_TYPE, contentId: id });

      void queryClient.invalidateQueries({ queryKey: orpc.visits.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });
    },
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  });

  const checkIn = useMutation(orpc.visits.checkIn.mutationOptions(options()));
  const complete = useMutation(orpc.visits.complete.mutationOptions(options()));
  const miss = useMutation(orpc.visits.miss.mutationOptions(options()));
  const remove = useMutation(orpc.visits.remove.mutationOptions(options(true)));

  return {
    checkIn: (id: string) => checkIn.mutate({ id }),
    complete: (id: string) => complete.mutate({ id }),
    miss: (id: string) =>
      void confirm({ message: t('miss-confirm', 'Mark this visit missed?') }).then(() =>
        miss.mutate({ id }),
      ),
    remove: (id: string) =>
      void confirm({ message: t('visit-delete-confirm', 'Delete this visit?') }).then(() =>
        remove.mutate({ id }),
      ),
    pending: checkIn.isPending || complete.isPending || miss.isPending || remove.isPending,
  };
};
