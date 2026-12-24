import { useAtomValue } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import { changeAtom } from '@/store/order.store';

/** What the cashier gives back for the cash just taken; nothing when it was exact. */
export const ChangeDue = ({ orderId }: { orderId: string | undefined }) => {
  const change = useAtomValue(changeAtom);
  const { currency } = useConfig();

  if (!change || change.orderId !== orderId) return null;

  return (
    // A toast comes up over it: the buyer waits for this while the sale's own is still shown.
    <div
      data-save-bar
      className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-center"
    >
      <p className="text-sm text-muted-foreground">
        Авсан {formatMoney(change.given, currency)} · Хариулт өгөх
      </p>
      <p className="text-3xl font-bold tabular-nums text-success-text">
        {formatMoney(change.back, currency)}
      </p>
    </div>
  );
};
