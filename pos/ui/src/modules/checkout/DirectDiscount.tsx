import { IconPercentage } from '@tabler/icons-react';
import { Input, PanelFormRow, Tabs } from 'erxes-ui';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useState } from 'react';
import { useCartPrices } from '@/hooks/useCartPrices';
import { formatMoney, toMajor, toMinor } from '@/lib/money';
import { cartChangedAtom } from '@/store/cart.store';
import { configAtom, directDiscountLimitAtom } from '@/store/config.store';
import { directDiscountAtom, directIsAmountAtom } from '@/store/order.store';

type Kind = 'percent' | 'amount';

export const DirectDiscount = () => {
  const directDiscountLimit = useAtomValue(directDiscountLimitAtom);
  const currency = useAtomValue(configAtom)?.currency ?? 'MNT';
  const { directBase: total } = useCartPrices();
  const [discount, setDiscount] = useAtom(directDiscountAtom);
  const [isAmount, setIsAmount] = useAtom(directIsAmountAtom);
  const setChanged = useSetAtom(cartChangedAtom);
  const [draft, setDraft] = useState<string | null>(null);

  if (!directDiscountLimit) return null;

  const amountLimit = Math.floor((total * directDiscountLimit) / 100);
  const amount = isAmount ? discount : Math.round((total * discount) / 100);
  const percent = total > 0 ? (amount * 100) / total : 0;
  const shown = isAmount ? toMajor(discount, currency) : discount;

  const change = (value: string) => {
    const parsed = Number(value.replace(/,/g, ''));
    const number = Number.isFinite(parsed) ? Math.max(parsed, 0) : 0;

    setDraft(value);
    setDiscount(
      isAmount
        ? Math.min(toMinor(number, currency), amountLimit)
        : Math.min(number, directDiscountLimit),
    );
    setChanged(true);
  };

  const switchKind = (value: Kind) => {
    const nextIsAmount = value === 'amount';

    setDraft(null);
    setIsAmount(nextIsAmount);
    setDiscount(nextIsAmount ? amount : Number(percent.toFixed(4)));
    setChanged(true);
  };

  const limitText = isAmount ? formatMoney(amountLimit, currency) : `${directDiscountLimit}%`;

  return (
    <PanelFormRow label="Хөнгөлөлт" icon={IconPercentage} htmlFor="directDiscount">
      <div className="flex items-center gap-1">
        <Tabs<Kind> value={isAmount ? 'amount' : 'percent'} onValueChange={switchKind}>
          <Tabs.List variant="segment">
            <Tabs.Trigger value="percent" variant="segment" size="sm" className="h-5 w-6">
              %
            </Tabs.Trigger>
            <Tabs.Trigger value="amount" variant="segment" size="sm" className="h-5 w-6">
              ₮
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs>
        <Input
          id="directDiscount"
          variant="bordered"
          text="sm"
          inputMode="decimal"
          aria-label="Нэмэх хямдрал"
          placeholder={`max ${limitText}`}
          className="min-w-0 flex-1 tabular-nums"
          value={draft ?? (shown ? String(shown) : '')}
          onChange={(event) => change(event.target.value)}
          onBlur={() => setDraft(null)}
        />
        {amount > 0 && (
          <span className="flex-none text-xs tabular-nums text-muted-foreground">
            −{formatMoney(amount, currency)}
          </span>
        )}
      </div>
    </PanelFormRow>
  );
};
