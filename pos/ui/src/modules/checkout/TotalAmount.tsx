import { IconHash } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useCartPrices } from '@/hooks/useCartPrices';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, toMajor } from '@/lib/money';
import { cartAtom } from '@/store/cart.store';

const labelClass = 'mb-1.5 text-2xs font-medium uppercase tracking-wider text-muted-foreground';

const ReceiptTotal = ({ total }: { total: number }) => {
  const { currency } = useConfig();
  const cart = useAtomValue(cartAtom);

  return (
    <div className="col-span-2 flex flex-col gap-1.5 px-0.5">
      <div className="flex items-center justify-between text-xs text-muted-foreground short:hidden">
        <span>Бараа</span>
        <span className="tabular-nums">
          {cart.length} нэр төрөл · {cart.reduce((sum, item) => sum + item.quantity, 0)} ширхэг
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium">Нийт дүн</span>
        <span className="truncate text-xl font-semibold tracking-tight tabular-nums">
          {toMajor(total, currency).toLocaleString()}
          <span className="ml-0.5 text-sm font-medium text-muted-foreground">
            {currency === 'MNT' ? '₮' : currency}
          </span>
        </span>
      </div>
    </div>
  );
};

export const TotalAmount = ({ receipt = false }: { receipt?: boolean }) => {
  const { order } = useActiveOrder();
  const { currency } = useConfig();
  const { total } = useCartPrices();
  const [date, number] = order?.number.split('_') ?? [];

  if (receipt) return <ReceiptTotal total={total} />;

  return (
    <div className="col-span-2 flex items-end justify-between gap-3 px-1 pb-1">
      <div className="min-w-0">
        <div className={labelClass}>Захиалга</div>
        {order ? (
          <div className="flex items-baseline gap-1">
            <IconHash
              className="size-3.5 self-center text-muted-foreground"
              stroke={3}
              aria-hidden
            />
            <span className="text-lg font-bold">{number}</span>
            <small className="text-xs text-muted-foreground">{date}</small>
          </div>
        ) : (
          <div className="text-lg font-semibold">Шинэ</div>
        )}
      </div>
      <div className="text-right">
        <div className={labelClass}>Нийт</div>
        <div className="text-xl font-semibold tracking-tight tabular-nums">
          {formatMoney(total, currency)}
        </div>
      </div>
    </div>
  );
};
