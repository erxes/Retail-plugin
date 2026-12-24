import { IconPackage } from '@tabler/icons-react';
import { useConfig } from '@/hooks/useConfig';
import { discountsOf } from '@/lib/discounts';
import { formatMoney } from '@/lib/money';
import type { Order, OrderItem } from '@/lib/types';
import { PanelEmpty } from '@/modules/records/SidePanel';

const lineAmount = (item: OrderItem) => Math.round(item.unitPrice * item.quantity);

const ItemLine = ({ item, money }: { item: OrderItem; money: (amount: number) => string }) => (
  <div className="flex items-start gap-3 py-2.5">
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{item.name}</div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {money(item.unitPrice)} × {item.quantity}
        </span>
      </div>
    </div>
    <div className="text-right">
      <div className="text-sm font-semibold tabular-nums">{money(lineAmount(item))}</div>
      {item.discount > 0 && (
        <div className="text-xs tabular-nums text-destructive-text">−{money(item.discount)}</div>
      )}
    </div>
  </div>
);

const Off = ({ label, amount }: { label: string; amount: string }) => (
  <div className="flex justify-between text-muted-foreground">
    <span>{label}</span>
    <span className="tabular-nums">−{amount}</span>
  </div>
);

export const OrderItems = ({ items, coupon }: Pick<Order, 'items' | 'coupon'>) => {
  const { currency } = useConfig();
  const money = (amount: number) => formatMoney(amount, currency);

  if (!items.length) return <PanelEmpty icon={IconPackage}>Бараа алга</PanelEmpty>;

  const total = items.reduce((sum, item) => sum + lineAmount(item), 0);
  const off = discountsOf(items);

  return (
    <div className="flex flex-col px-4 pb-3">
      <div className="divide-y">
        {items.map((item) => (
          <ItemLine key={item.id} item={item} money={money} />
        ))}
      </div>
      <div className="mt-1 flex flex-col gap-1 border-t pt-3 text-xs">
        {off.own > 0 && <Off label="Хямдрал" amount={money(off.own)} />}
        {off.coupon > 0 && <Off label={`Купон ${coupon?.code ?? ''}`} amount={money(off.coupon)} />}
        <div className="flex justify-between text-sm font-semibold">
          <span>Барааны дүн</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
      </div>
    </div>
  );
};
