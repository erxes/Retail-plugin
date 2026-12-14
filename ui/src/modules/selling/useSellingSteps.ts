import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { ORDER_TYPE, PRICE_LIST_TYPE, useSellingRefresh } from './useOrders.ts';

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useSellingSteps = () => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();
  const refresh = useSellingRefresh();
  const moved = { onSuccess: refresh, onError };

  const leaves = (contentType: string) => ({
    onSuccess: ({ id }: { id: string }) => {
      dismiss({ contentType, contentId: id });
      refresh();
    },
    onError,
  });

  const ship = useMutation(orpc.orders.ship.mutationOptions(moved));
  const cancel = useMutation(orpc.orders.cancel.mutationOptions(moved));
  const takeBack = useMutation(orpc.orders.return.mutationOptions(moved));
  const remove = useMutation(orpc.orders.remove.mutationOptions(leaves(ORDER_TYPE)));
  const listStatus = useMutation(orpc.priceLists.setStatus.mutationOptions(moved));
  const removeList = useMutation(orpc.priceLists.remove.mutationOptions(leaves(PRICE_LIST_TYPE)));

  const asking = (message: string, run: () => void) => () => void confirm({ message }).then(run);

  return {
    ship: (id: string) =>
      asking(
        t('order-ship-confirm', 'Hand this order over? Its goods leave stock and it is billed.'),
        () => ship.mutate({ id }),
      )(),
    cancel: (id: string) =>
      asking(t('order-cancel-confirm', 'Cancel this order? What it holds is free again.'), () =>
        cancel.mutate({ id }),
      )(),
    takeBack: (id: string) =>
      asking(t('order-return-confirm', 'Take this order back? Its goods return to stock.'), () =>
        takeBack.mutate({ id }),
      )(),
    remove: (id: string) =>
      asking(t('order-delete-confirm', 'Delete this draft order?'), () => remove.mutate({ id }))(),
    archiveList: (id: string) => listStatus.mutate({ id, status: 'archived' }),
    restoreList: (id: string) => listStatus.mutate({ id, status: 'active' }),
    removeList: (id: string) =>
      asking(t('price-list-delete-confirm', 'Delete this price list?'), () =>
        removeList.mutate({ id }),
      )(),
    pending:
      ship.isPending ||
      cancel.isPending ||
      takeBack.isPending ||
      remove.isPending ||
      listStatus.isPending ||
      removeList.isPending,
  };
};
