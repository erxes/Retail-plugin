import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, toast } from 'erxes-ui';
import { orpc } from '@/lib/orpc';

export const FetchRemainders = () => {
  const queryClient = useQueryClient();

  const refetch = useMutation(
    orpc.remainders.refetch.mutationOptions({
      onSuccess: async ({ count }) => {
        toast({ variant: 'success', title: `${count} барааны үлдэгдэл татлаа` });
        await queryClient.invalidateQueries({ queryKey: orpc.remainders.key() });
      },
      onError: ({ message }) => toast({ variant: 'destructive', title: message }),
    }),
  );

  return (
    <Button variant="outline" disabled={refetch.isPending} onClick={() => refetch.mutate({})}>
      {refetch.isPending && <Spinner size="sm" />}
      Үлдэгдэл татах
    </Button>
  );
};
