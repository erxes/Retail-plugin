import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { B2B_STORE_TYPE, DECISION_TAB, ZONE_TYPE } from './useB2b.tsx';

export const useB2bRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.b2bStores.key(), orpc.zones.key(), orpc.dashboard.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};

export const useB2bSteps = () => {
  const { t } = useTranslation('retail');
  const { askDelete } = useAsk();
  const { open, dismiss } = useOpenRecord();
  const refresh = useB2bRefresh();

  const leaves = (contentType: string) => ({
    onSuccess: ({ id }: { id: string }) => {
      dismiss({ contentType, contentId: id });
      refresh();
    },
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  });

  const removeStore = useMutation(orpc.b2bStores.remove.mutationOptions(leaves(B2B_STORE_TYPE)));
  const removeZone = useMutation(orpc.zones.remove.mutationOptions(leaves(ZONE_TYPE)));

  return {
    decide: (id: string) => open({ contentType: B2B_STORE_TYPE, contentId: id, tab: DECISION_TAB }),
    removeStore: (id: string) =>
      askDelete(t('store-delete-confirm', 'Delete this application?'), () =>
        removeStore.mutate({ id }),
      ),
    removeZone: (id: string) =>
      askDelete(t('zone-delete-confirm', 'Delete this zone?'), () => removeZone.mutate({ id })),
    pending: removeStore.isPending || removeZone.isPending,
  };
};
