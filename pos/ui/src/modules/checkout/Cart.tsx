import { IconShoppingBag } from '@tabler/icons-react';
import { cn, Empty, ScrollArea } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { AnimatePresence } from 'motion/react';
import { useCartPrices } from '@/hooks/useCartPrices';
import { cartAtom } from '@/store/cart.store';
import { CART_COLUMNS, CartItem } from './CartItem';

export const Cart = () => {
  const cart = useAtomValue(cartAtom);
  const { lineOf } = useCartPrices();

  if (!cart.length) {
    return (
      <Empty size="sm">
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconShoppingBag aria-hidden="true" />
          </Empty.Media>
          <Empty.Title>Сагс хоосон</Empty.Title>
          <Empty.Description>Бараа дээр дарж захиалгад нэмнэ үү.</Empty.Description>
        </Empty.Header>
      </Empty>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          CART_COLUMNS.row,
          'shrink-0 border-b py-1.5 text-xs font-medium text-muted-foreground',
        )}
      >
        <span className="min-w-0 flex-1">Бараа</span>
        <span className={cn(CART_COLUMNS.count, 'text-center')}>Тоо</span>
        <span className={CART_COLUMNS.total}>Дүн</span>
        <span className={CART_COLUMNS.more} />
      </div>
      <ScrollArea className="min-h-0 flex-1" fitWidth>
        <div className="divide-y border-b">
          <AnimatePresence>
            {cart.map((item, index) => (
              <CartItem key={item.key} item={item} line={lineOf(item)} first={index === 0} />
            ))}
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  );
};
