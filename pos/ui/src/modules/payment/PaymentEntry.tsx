import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useState } from 'react';
import { paidOf, useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, toMajor, toMinor } from '@/lib/money';
import { orpc, refreshOrders } from '@/lib/orpc';
import { changeAtom } from '@/store/order.store';
import { currentPaymentTypeAtom } from '@/store/ui.store';
import { AmountKeys, PaymentTypeInput, useAmountEntry } from './PaymentTypeInput';

const cashSuggestions = (unpaid: number, currency: string) => {
  const major = toMajor(unpaid, currency);

  const rounded = [1000, 5000, 10_000, 20_000, 50_000, 100_000].map(
    (step) => Math.ceil(major / step) * step,
  );

  return [...new Set([major, ...rounded])]
    .filter((value) => value >= major)
    .slice(0, 4)
    .map((value) => toMinor(value, currency));
};

const CashSuggestions = ({
  unpaid,
  onPick,
}: {
  unpaid: number;
  onPick: (text: string) => void;
}) => {
  const { currency } = useConfig();

  return (
    <div className="grid auto-cols-fr grid-flow-col gap-2 max-sm:gap-1">
      {cashSuggestions(unpaid, currency).map((value) => (
        <Button
          key={value}
          variant="outline"
          size="lg"
          className="h-10 tabular-nums max-sm:px-0"
          onClick={() => onPick(String(toMajor(value, currency)))}
        >
          {formatMoney(value, currency)}
        </Button>
      ))}
    </div>
  );
};

const useAddPayment = () => {
  const queryClient = useQueryClient();
  const setType = useSetAtom(currentPaymentTypeAtom);

  /** Back to what is paid and what is left, once the order has other payments than were seen here. */
  const showPaid = async (id: string, seen: number | undefined) => {
    await refreshOrders(queryClient);

    const now = queryClient.getQueryData(orpc.orders.detail.queryKey({ input: { id } }));

    if (now && paidOf(now) !== seen) setType(null);
  };

  return useMutation(
    orpc.orders.addPayment.mutationOptions({
      onSuccess: async (saved) => {
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: saved.id } }), saved);
        await refreshOrders(queryClient);
        setType(null);
      },
      onError: ({ message }, { id, paidBefore }) => {
        toast({ variant: 'destructive', description: message });
        // The money may be on the order all the same: only the answer lost, or another device's.
        void showPaid(id, paidBefore);
      },
    }),
  );
};

export const SubmitPayment = ({
  pending,
  disabled,
  onClick,
  children,
}: {
  pending: boolean;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) => (
  <Button
    size="lg"
    className="h-12 w-full snug:h-11"
    disabled={disabled || pending}
    onClick={onClick}
  >
    {pending && <Spinner size="sm" />}
    <span className="text-base">{children}</span>
  </Button>
);

export const PaymentEntry = ({ max, note }: { max?: number; note?: string }) => {
  const type = useAtomValue(currentPaymentTypeAtom);
  const { order, paid, unpaid } = useActiveOrder();
  // As it was when this was opened: the hub adds nothing to an order paid more since.
  const [paidBefore] = useState(paid);
  const cash = type === 'cash';
  const entry = useAmountEntry(Math.min(unpaid, max ?? unpaid), { overpay: cash });
  const pay = useAddPayment();
  const setChange = useSetAtom(changeAtom);
  const { amount } = entry;

  if (!order || !type) return null;

  const submit = () => {
    // Any payment that isn't more cash than is left takes the change of one refused before with it.
    setChange(
      cash && entry.entered > unpaid
        ? { orderId: order.id, given: entry.entered, back: entry.entered - unpaid }
        : null,
    );

    const payment = cash
      ? { cashAmount: amount }
      : type === 'mobile'
        ? { mobileAmount: amount }
        : { paidAmounts: [{ type, amount }] };

    pay.mutate({ id: order.id, paidBefore, ...payment });
  };

  return (
    <div className="flex flex-col gap-4 snug:gap-2.5">
      <PaymentTypeInput entry={entry} rest={unpaid - (cash ? entry.entered : amount)} />
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {cash && entry.kind === 'amount' && (
        <CashSuggestions unpaid={unpaid} onPick={entry.setText} />
      )}
      <AmountKeys entry={entry} />
      <SubmitPayment
        pending={pay.isPending}
        disabled={unpaid === 0 || amount <= 0}
        onClick={submit}
      >
        Гүйлгээ хийх
      </SubmitPayment>
    </div>
  );
};
