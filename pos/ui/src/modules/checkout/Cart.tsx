import { IconListCheck, IconShoppingBag, IconTrash } from '@tabler/icons-react';
import { Button, Checkbox, cn, Empty, ScrollArea, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useCartPrices } from '@/hooks/useCartPrices';
import { ChangeDue } from '@/modules/payment/ChangeDue';
import { cartAtom, removeFromCartAtom } from '@/store/cart.store';
import { changeAtom } from '@/store/order.store';
import { CART_COLUMNS, CartItem } from './CartItem';

/** The header while picking lines: all or none, how many, take them off, or stop. */
const PickBar = ({
  total,
  picked,
  onPickAll,
  onRemove,
  onDone,
}: {
  total: number;
  picked: number;
  onPickAll: (all: boolean) => void;
  onRemove: () => void;
  onDone: () => void;
}) => (
  <div className={cn(CART_COLUMNS.row, 'shrink-0 border-b bg-accent/50 py-1.5 text-xs')}>
    <Checkbox
      aria-label="Бүгдийг сонгох"
      checked={picked > 0 && picked === total}
      indeterminate={picked > 0 && picked < total}
      onCheckedChange={(checked) => onPickAll(checked)}
    />
    <span className="min-w-0 flex-1 font-medium">{picked} сонгосон</span>
    <Button size="sm" tone="destructive" variant="ghost" disabled={picked === 0} onClick={onRemove}>
      <IconTrash />
      Хасах
    </Button>
    <Button size="sm" variant="ghost" tone="muted" onClick={onDone}>
      Болих
    </Button>
  </div>
);

/** Between sales: what to do next, and the last buyer's change while they are still here. */
const EmptyCart = () => {
  const change = useAtomValue(changeAtom);

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconShoppingBag aria-hidden="true" />
        </Empty.Media>
        <Empty.Title>Сагс хоосон</Empty.Title>
        <Empty.Description>Баркод уншуулах эсвэл бараа дээр дарж нэмнэ үү.</Empty.Description>
      </Empty.Header>
      {change && <ChangeDue orderId={change.orderId} />}
    </Empty>
  );
};

/** The cart's column names, and the button that starts picking lines to take off. */
const CartHead = ({ onPick }: { onPick: () => void }) => (
  <div
    className={cn(
      CART_COLUMNS.row,
      'shrink-0 border-b py-1.5 text-xs font-medium text-muted-foreground',
    )}
  >
    <Button
      variant="ghost"
      size="icon"
      tone="muted"
      aria-label="Сонгож хасах"
      title="Сонгож хасах"
      className="size-5 flex-none"
      onClick={onPick}
    >
      <IconListCheck />
    </Button>
    <span className="min-w-0 flex-1">Бараа</span>
    <span className={cn(CART_COLUMNS.count, 'text-center')}>Тоо</span>
    <span className={CART_COLUMNS.total}>Дүн</span>
    <span className={CART_COLUMNS.more} />
  </div>
);

export const Cart = () => {
  const cart = useAtomValue(cartAtom);
  const remove = useSetAtom(removeFromCartAtom);
  const { lineOf } = useCartPrices();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // A line that left the cart is no longer picked.
  const chosen = picked.filter((key) => cart.some((item) => item.key === key));

  const stop = () => {
    setPicking(false);
    setPicked([]);
  };

  if (!cart.length) return <EmptyCart />;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {picking ? (
        <PickBar
          total={cart.length}
          picked={chosen.length}
          onPickAll={(all) => setPicked(all ? cart.map((item) => item.key) : [])}
          onRemove={() => {
            remove(chosen);
            toast({ variant: 'success', description: `${chosen.length} бараа хасагдлаа` });
            stop();
          }}
          onDone={stop}
        />
      ) : (
        <CartHead onPick={() => setPicking(true)} />
      )}
      <ScrollArea className="min-h-0 flex-1" fitWidth>
        <div className="divide-y border-b">
          <AnimatePresence>
            {cart.map((item, index) => (
              <CartItem
                key={item.key}
                item={item}
                line={lineOf(item)}
                first={index === 0}
                picking={
                  picking
                    ? {
                        picked: chosen.includes(item.key),
                        onPick: (on) =>
                          setPicked((keys) =>
                            on ? [...keys, item.key] : keys.filter((key) => key !== item.key),
                          ),
                      }
                    : undefined
                }
              />
            ))}
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  );
};
