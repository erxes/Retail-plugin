import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { Receipt } from '@/lib/types';

/** The return is saved either way; a tax receipt that didn't go back is the cashier's to see to. */
const tellReturned = (receipts: Receipt[]) => {
  const left = receipts.find((receipt) => receipt.kind === 'return' && receipt.status === 'failed');

  if (left)
    toast({
      variant: 'warning',
      title: 'Буцаалт хадгалагдлаа, и-баримт нь буцаагдсангүй',
      description: left.error ?? 'Захиалгын «И-баримт» хэсгээс дахин илгээнэ үү.',
    });
  else toast({ variant: 'success', description: 'Буцаалт амжилттай хадгалагдлаа' });
};

export const useReturn = (onDone: () => void) => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.orders.return.mutationOptions({
      onSuccess: async ({ id }) => {
        onDone();
        await Promise.all([
          refreshOrders(queryClient),
          queryClient.invalidateQueries({ queryKey: orpc.receipts.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.logs.key() }),
        ]);
        tellReturned(
          await queryClient.query(orpc.receipts.ofOrder.queryOptions({ input: { orderId: id } })),
        );
      },
      onError: ({ message }) => toast({ description: message, variant: 'destructive' }),
    }),
  );
};
