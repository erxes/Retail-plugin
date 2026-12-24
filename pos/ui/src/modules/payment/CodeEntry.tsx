import { IconAlertCircle } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Input, Label } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { orpc, refreshOrders } from '@/lib/orpc';
import { createScanner } from '@/modules/products/scanner';
import { currentPaymentTypeAtom } from '@/store/ui.store';
import { SubmitPayment } from './PaymentEntry';

/** Uses a code on the order; then the dialog is back at what is paid and what is left. */
const useCodeOn = (orderId: string | undefined) => {
  const queryClient = useQueryClient();
  const setType = useSetAtom(currentPaymentTypeAtom);

  const use = useMutation(
    orpc.orders.useCode.mutationOptions({
      onSuccess: async (saved) => {
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: saved.id } }), saved);
        await refreshOrders(queryClient);
        setType(null);
      },
      // It may be on the order all the same: only the answer lost.
      onError: () => refreshOrders(queryClient),
    }),
  );

  return {
    use: (code: string) => {
      if (orderId && code.trim() && !use.isPending) use.mutate({ id: orderId, code });
    },
    isPending: use.isPending,
    error: use.error,
  };
};

/** A coupon's or a gift voucher's code, typed or scanned: erxes says which of the two it is. */
export const CodeEntry = () => {
  const { order } = useActiveOrder();
  const { use, isPending, error } = useCodeOn(order?.id);
  const [code, setCode] = useState('');
  const [scanner] = useState(createScanner);

  return (
    <form
      className="flex flex-col gap-4 snug:gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        use(code);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label variant="muted" htmlFor="code">
          Купон, ваучерын код
        </Label>
        <Input
          autoFocus
          id="code"
          variant="bordered"
          className="h-12 text-lg font-semibold uppercase placeholder:normal-case"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="Жишээ: ZUN2026"
          disabled={isPending}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            // With the computer's keyboard in Mongolian a scan comes in Cyrillic: it is read by its keys.
            const scanned = scanner.read(event.nativeEvent);

            if (!scanned) return;

            event.preventDefault();
            setCode(scanned);
            use(scanned);
          }}
        />
      </div>
      {error && !isPending && (
        <Alert variant="destructive">
          <IconAlertCircle aria-hidden />
          <Alert.Description>{error.message}</Alert.Description>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Купон захиалгын дүнгээс хасагдана. Ваучер төлбөрт орно, нэг удаа ашиглагдана.
      </p>
      <SubmitPayment pending={isPending} disabled={!code.trim()} onClick={() => use(code)}>
        Ашиглах
      </SubmitPayment>
    </form>
  );
};
