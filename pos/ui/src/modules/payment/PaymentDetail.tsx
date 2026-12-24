import { IconAlertCircle, IconCircleCheck, IconHash, IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, cn, Dialog, Spinner, toast } from 'erxes-ui';
import { useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import { orpc, refreshOrders } from '@/lib/orpc';
import { Ebarimt } from './Ebarimt';
import { OrderDiscount } from './OrderDiscount';
import { PaidTypes } from './PaidTypes';
import { orderSequence } from '@/lib/utils';

/** Takes what the cashier typed off the order. What was paid online stays, or goes on it now. */
const ClearPayments = ({ orderId, onCleared }: { orderId: string; onCleared: () => void }) => {
  const queryClient = useQueryClient();

  const clear = useMutation(
    orpc.orders.clearPayments.mutationOptions({
      onSuccess: (saved) => {
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: saved.id } }), saved);
        onCleared();
      },
      onError: async ({ message }) => {
        toast({ variant: 'destructive', description: message });
        await refreshOrders(queryClient);
      },
    }),
  );

  return (
    <Button
      variant="ghost"
      tone="destructive"
      size="sm"
      className="mt-1"
      disabled={clear.isPending}
      onClick={() => clear.mutate({ id: orderId })}
    >
      {clear.isPending ? <Spinner size="sm" /> : <IconX />}
      Төлбөр цуцлах
    </Button>
  );
};

/** Brings what it is on into view: on a handheld the payments are under the fold. */
const intoView = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'center' });

/** Why the sale can't be closed as it was paid, over the button that puts it right. */
const Refusal = ({ why }: { why: string }) => (
  <Alert ref={intoView} variant="destructive" className="mt-2">
    <IconAlertCircle aria-hidden />
    <Alert.Description>{why}</Alert.Description>
  </Alert>
);

const Progress = ({ paid, total, isPaid }: { paid: number; total: number; isPaid: boolean }) => {
  const { currency } = useConfig();
  const progress = isPaid ? 100 : total ? Math.min((paid / total) * 100, 100) : 0;
  const cssVariables: Record<`--${string}`, string> = { '--progress': `${progress}%` };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-2 overflow-hidden rounded-full bg-primary/10">
        <div
          style={cssVariables}
          className={cn(
            'h-full w-(--progress) rounded-full transition-[width] duration-500',
            isPaid ? 'bg-success' : 'bg-primary',
          )}
        />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Төлсөн {formatMoney(paid, currency)}</span>
        {isPaid ? (
          <span className="flex items-center gap-1 font-semibold text-success-text">
            <IconCircleCheck className="size-3.5" />
            Бүрэн төлөгдсөн
          </span>
        ) : (
          <span>{Math.round(progress)}%</span>
        )}
      </div>
    </div>
  );
};

export const PaymentDetail = ({
  ebarimtOpen,
  onEbarimtOpen,
}: {
  ebarimtOpen: boolean;
  onEbarimtOpen: (open: boolean) => void;
}) => {
  const { order, paid, unpaid, paidUp: isPaid } = useActiveOrder();
  const { currency } = useConfig();
  const [refusal, setRefusal] = useState<string>();
  const total = order?.totalAmount ?? 0;

  return (
    <div className="flex flex-auto flex-col">
      <div className="flex h-16 flex-none items-center justify-between border-b px-5 snug:h-12">
        <div className="flex items-center gap-1 text-sm font-semibold">
          <IconHash className="size-4 text-muted-foreground" />
          {order ? orderSequence(order.number) : '—'}
        </div>
        <Dialog.Close render={<Button variant="ghost" size="icon" aria-label="Хаах" />}>
          <IconX />
        </Dialog.Close>
      </div>
      <div className="flex flex-none flex-col gap-4 px-5 py-6 snug:gap-2 snug:py-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Нийт төлөх
          </p>
          <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">
            {formatMoney(total, currency)}
          </p>
        </div>
        {order && <OrderDiscount order={order} />}
        <Progress paid={paid} total={total} isPaid={isPaid} />
      </div>
      <div className="flex flex-auto flex-col gap-1 border-t px-5 py-4">
        {order && <PaidTypes order={order} />}
        {paid === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">Төлбөр хийгдээгүй байна</p>
        )}
        {refusal && <Refusal why={refusal} />}
        {order && paid > 0 && (
          <div>
            <ClearPayments orderId={order.id} onCleared={() => setRefusal(undefined)} />
          </div>
        )}
      </div>
      <div className="flex flex-none flex-col gap-3 border-t px-5 py-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-muted-foreground">Үлдэгдэл</span>
          <span
            className={cn(
              'text-xl font-bold tabular-nums',
              isPaid ? 'text-success-text' : 'text-primary-text',
            )}
          >
            {formatMoney(unpaid, currency)}
          </span>
        </div>
        <Ebarimt open={ebarimtOpen} onOpenChange={onEbarimtOpen} onRefused={setRefusal} />
      </div>
    </div>
  );
};
