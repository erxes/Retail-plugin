import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, type ButtonProps, Spinner, toast } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { orpc } from '@/lib/orpc';
import { currentPosIdAtom } from '@/store/config.store';

export const SyncConfig = ({ children, ...props }: ButtonProps) => {
  const posId = useAtomValue(currentPosIdAtom);
  const queryClient = useQueryClient();

  const sync = useMutation(
    orpc.configs.sync.mutationOptions({
      onSuccess: async () => {
        toast({ variant: 'success', title: 'Кассын тохиргоо, бараа, ширээг шинэчиллээ' });
        await queryClient.invalidateQueries({ queryKey: orpc.configs.key() });
      },
      onError: ({ message }) => toast({ variant: 'destructive', title: message }),
    }),
  );

  return (
    <Button
      {...props}
      disabled={!posId || sync.isPending}
      onClick={() => posId && sync.mutate({ posId })}
    >
      {sync.isPending && <Spinner size="sm" />}
      {children}
    </Button>
  );
};
