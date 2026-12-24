import { IconPercentage } from '@tabler/icons-react';
import { cn, Input, Tabs, Toggle } from 'erxes-ui';
import { useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, toMajor, toMinor } from '@/lib/money';
import { Keys } from './Keys';

type AmountKind = 'amount' | 'percent';

const shown = (text: string) => (/^\d+$/.test(text) ? Number(text).toLocaleString() : text);

export const useAmountEntry = (cap: number, { overpay = false } = {}) => {
  const { order } = useActiveOrder();
  const { currency } = useConfig();
  const [kind, setKind] = useState<AmountKind>('amount');
  const [text, setText] = useState(String(toMajor(cap, currency)));
  const total = order?.totalAmount ?? 0;

  const minorOf = (value: string, of: AmountKind) => {
    const typed = Number(value) || 0;

    return of === 'percent' ? Math.round((total * typed) / 100) : toMinor(typed, currency);
  };

  const textOf = (amount: number, of: AmountKind) =>
    of === 'percent'
      ? String(total ? Number(((amount * 100) / total).toFixed(2)) : 0)
      : String(toMajor(amount, currency));

  const entered = minorOf(text, kind);

  const enter = (next: string) =>
    setText(!overpay && minorOf(next, kind) > cap ? textOf(cap, kind) : next);

  const switchKind = (next: AmountKind) => {
    setKind(next);
    setText(textOf(entered, next));
  };

  return { kind, switchKind, text, setText: enter, entered, amount: Math.min(entered, cap) };
};

type AmountEntry = ReturnType<typeof useAmountEntry>;

const KindToggle = ({ entry }: { entry: AmountEntry }) => {
  const { currency } = useConfig();
  const percent = entry.kind === 'percent';

  return (
    <Toggle
      size="lg"
      aria-label="Хувиар оруулах"
      pressed={percent}
      onPressedChange={(pressed) => entry.switchKind(pressed ? 'percent' : 'amount')}
      // A handheld has room for the amount alone: the tabs under it do the same.
      className="size-11 flex-none max-md:hidden"
    >
      {percent ? (
        <IconPercentage stroke={3} />
      ) : (
        <span className="text-2xl font-bold">{currency === 'MNT' ? '₮' : currency}</span>
      )}
    </Toggle>
  );
};

export const PaymentTypeInput = ({ entry, rest }: { entry: AmountEntry; rest: number }) => {
  const { currency } = useConfig();

  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border bg-background px-4 py-3 shadow-xs max-md:px-2 snug:py-1">
      <div className="flex min-w-0 flex-auto items-center gap-1">
        <KindToggle entry={entry} />
        <Input
          aria-label={entry.kind === 'percent' ? 'Төлөх хувь' : 'Төлөх дүн'}
          variant="flush"
          inputMode="decimal"
          className="h-11 min-w-0 flex-1 text-2xl font-bold tabular-nums"
          value={shown(entry.text)}
          onChange={(event) => entry.setText(event.target.value.replace(/[^0-9.]/g, ''))}
        />
      </div>
      <div className="flex-none text-right">
        <div className="text-xs text-muted-foreground">{rest < 0 ? 'Хариулт' : 'Үлдэгдэл'}</div>
        <div
          className={cn('text-base font-semibold tabular-nums', rest < 0 && 'text-success-text')}
        >
          {formatMoney(Math.abs(rest), currency)}
        </div>
      </div>
    </div>
  );
};

export const AmountKeys = ({ entry }: { entry: AmountEntry }) => (
  <Tabs<AmountKind> value={entry.kind} onValueChange={entry.switchKind}>
    {/* On a screen that is low but wide, the ₮ or % beside the amount switches it. */}
    <Tabs.List variant="segment" className="mb-3 grid w-full grid-cols-2 snug:mb-2 md:short:hidden">
      <Tabs.Trigger value="amount" variant="segment">
        Дүнгээр
      </Tabs.Trigger>
      <Tabs.Trigger value="percent" variant="segment">
        Хувиар
      </Tabs.Trigger>
    </Tabs.List>
    <Keys value={entry.text} onChange={entry.setText} />
  </Tabs>
);
