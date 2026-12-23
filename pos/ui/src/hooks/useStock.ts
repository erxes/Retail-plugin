import { toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import type { Product } from '@/lib/types';
import { addToCartAtom, cartAtom } from '@/store/cart.store';
import { useConfig } from './useConfig';
import { useRemainders } from './useRemainders';

/**
 * The most of a product the cart may hold, when the POS sells no more than its stock: what the hub
 * keeps of it. Undefined: the POS doesn't check, or the hub has no stock for it yet.
 */
export const useStockLimit = () => {
  const { config } = useConfig();
  const { leftOf } = useRemainders();

  return (productId: string) => (config.pos.checkRemainder ? leftOf(productId) : undefined);
};

/** How much of a product the cart holds, over its lines. */
export const useInCart = () => {
  const cart = useAtomValue(cartAtom);

  return (productId: string, exceptKey?: string) =>
    cart
      .filter((item) => item.productId === productId && item.key !== exceptKey)
      .reduce((sum, item) => sum + item.quantity, 0);
};

export const shortOf = (name: string, left: number) =>
  toast({ variant: 'destructive', description: `${name}: үлдэгдэл ${left}` });

/** More of the product into the cart, one unless said, as far as the stock has it. */
export const useAddToCart = () => {
  const add = useSetAtom(addToCartAtom);
  const limitOf = useStockLimit();
  const inCart = useInCart();

  return (product: Product, count = 1) => {
    const limit = limitOf(product.id);

    if (limit !== undefined && inCart(product.id) + count > limit) {
      shortOf(product.name, limit);

      return;
    }

    add(product, count);
  };
};
