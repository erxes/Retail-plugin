import { ORPCError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { Order, Receipt } from '@/lib/types';
import { shortNumber } from '@/lib/utils';
import { printerUnknownAtom } from '@/store/device.store';

const tellNoReceipt = ({ error }: Receipt) =>
  toast({
    variant: 'warning',
    title: 'И-баримт гарсангүй',
    description: `${error ? `${error}. ` : ''}«Захиалгын түүх»-ээс дахин илгээнэ үү.`,
  });

/**
 * Closes a sale whose payments cover it. `onRefused` hears why the hub won't, as when the buyer paid
 * online besides what the cashier typed: that is for the cashier to put right first.
 */
export const useSettle = ({
  onSettled,
  onRefused,
}: {
  onSettled: (id: string) => void;
  onRefused: (why: string) => void;
}) => {
  const queryClient = useQueryClient();
  const printerUnknown = useAtomValue(printerUnknownAtom);

  const finish = async (paid: Order) => {
    const issued = await queryClient.query(
      orpc.receipts.ofOrder.queryOptions({ input: { orderId: paid.id } }),
    );

    const failed = issued.find((receipt) => receipt.status === 'failed');

    if (failed) tellNoReceipt(failed);
    // While none is known the printers are asked for next, and a toast would lie over them.
    else if (!printerUnknown)
      toast({
        variant: 'success',
        title: 'Төлбөр амжилттай төлөгдлөө',
        description: `Захиалга ${shortNumber(paid.number)}`,
      });

    onSettled(paid.id);
  };

  return useMutation(
    orpc.orders.settle.mutationOptions({
      onSuccess: async (paid) => {
        await refreshOrders(queryClient);
        await finish(paid);
      },
      onError: async (error, { id }) => {
        const refused = error instanceof ORPCError && error.code === 'CONFLICT';

        if (!refused) toast({ variant: 'destructive', description: error.message });

        await refreshOrders(queryClient);

        const now = queryClient.getQueryData(orpc.orders.detail.queryKey({ input: { id } }));

        // Closed all the same: only the answer was lost, or another device was first.
        if (now?.paidAt) await finish(now);
        else if (refused) onRefused(error.message);
      },
    }),
  );
};
