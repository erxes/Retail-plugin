import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { orpc } from '@/lib/orpc';
import { configsAtom, currentPosIdAtom, currentUserAtom } from '@/store/config.store';
import { onTillAtom } from '@/store/device.store';
import { setInitialAtom } from '@/store/order.store';
import { sessionTokenAtom } from '@/store/session.store';

/** Signs the cashier of a POS that is no more out, and drops the cart, as its goods were that POS's. */
const useLeave = () => {
  const user = useAtomValue(currentUserAtom);
  const setToken = useSetAtom(sessionTokenAtom);
  const setInitial = useSetAtom(setInitialAtom);
  const queryClient = useQueryClient();

  return async () => {
    if (!user) return;

    setToken(null);
    setInitial();
    await queryClient.resetQueries({ queryKey: orpc.auth.currentUser.key() });
  };
};

/**
 * Takes the picked POS off this device, once whoever pressed says yes. `remove` is null where there
 * is nothing to take off: on another device, or with one POS alone. Why the hub refused is `refusal`.
 */
export const useRemovePos = () => {
  const onTill = useAtomValue(onTillAtom);
  const configs = useAtomValue(configsAtom) ?? [];
  const posId = useAtomValue(currentPosIdAtom);
  const pos = configs.find((one) => one.id === posId);
  const leave = useLeave();
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();

  const removal = useMutation(
    orpc.configs.remove.mutationOptions({
      onSuccess: async () => {
        toast({ variant: 'success', title: `«${pos?.name ?? ''}» кассыг хаслаа` });
        // The till goes to the first POS left, and asks who sells there.
        await queryClient.invalidateQueries({ queryKey: orpc.configs.list.key() });
        await leave();
      },
    }),
  );

  const remove = () =>
    pos &&
    void confirm({
      message: `«${pos.name}» кассыг энэ төхөөрөмжөөс хасах уу?`,
      options: {
        description: 'Дахин зарах бол менежерээс шинэ холбоос, код авч холбоно.',
        okLabel: 'Хасах',
        cancelLabel: 'Болих',
        variants: { ok: 'destructive' },
      },
    }).then(() => removal.mutate({ posId: pos.id }));

  return {
    remove: onTill && configs.length > 1 && pos ? remove : null,
    removing: removal.isPending,
    refusal: removal.variables?.posId === posId ? removal.error?.message : undefined,
  };
};
