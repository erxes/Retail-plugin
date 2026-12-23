import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useActiveOrder } from '@/hooks/useActiveOrder';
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
    <div className="flex flex-wrap gap-2">
      {cashSuggestions(unpaid, currency).map((value) => (
        <Button
          key={value}
          variant="outline"
          size="lg"
          className="h-10 flex-1 tabular-nums"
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

  return useMutation(
    orpc.orders.addPayment.mutationOptions({
      onSuccess: async (saved) => {
        queryClient.setQueryData(orpc.orders.detail.queryKey({ input: { id: saved.id } }), saved);
        await refreshOrders(queryClient);
        setType(null);
      },
      onError: ({ message }) => toast({ variant: 'destructive', description: message }),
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
  <Button size="lg" className="h-12 w-full" disabled={disabled || pending} onClick={onClick}>
    {pending && <Spinner size="sm" />}
    <span className="text-base">{children}</span>
  </Button>
);

export const PaymentEntry = ({ max, note }: { max?: number; note?: string }) => {
  const type = useAtomValue(currentPaymentTypeAtom);
  const { order, unpaid } = useActiveOrder();
  const cash = type === 'cash';
  const entry = useAmountEntry(Math.min(unpaid, max ?? unpaid), { overpay: cash });
  const pay = useAddPayment();
  const setChange = useSetAtom(changeAtom);
  const { amount } = entry;

  if (!order || !type) return null;

  const submit = () => {
    if (cash)
      setChange(
        entry.entered > unpaid
          ? { orderId: order.id, given: entry.entered, back: entry.entered - unpaid }
          : null,
      );

    pay.mutate(
      cash
        ? { id: order.id, cashAmount: amount }
        : type === 'mobile'
          ? { id: order.id, mobileAmount: amount }
          : { id: order.id, paidAmounts: [{ type, amount }] },
    );
  };

  return (
    <div className="flex flex-col gap-4">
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
