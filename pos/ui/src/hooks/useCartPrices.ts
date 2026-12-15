import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { orpc } from '@/lib/orpc';
import type { OrderItem } from '@/lib/types';
import { cartAtom, cartChangedAtom, cartTotalAtom } from '@/store/cart.store';
import { pulledAtAtom } from '@/store/config.store';
import { useActiveOrder } from './useActiveOrder';
import { useSettledOrderInput } from './useOrderInput';

/** A line as the hub priced it. */
export type PricedLine = Pick<
  OrderItem,
  'productId' | 'name' | 'unitPrice' | 'quantity' | 'discountPercent' | 'discount'
> & { id?: string | undefined };

/**
 * The cart as the hub prices it: the open order while the cart is as saved, else a preview of
 * saving it, asked once the cart settles. Until a preview comes the total is the cart's at shelf
 * prices. `lineOf` finds a cart line's priced line.
 */
export const useCartPrices = () => {
  const cart = useAtomValue(cartAtom);
  const changed = useAtomValue(cartChangedAtom);
  const listTotal = useAtomValue(cartTotalAtom);
  const { order } = useActiveOrder();
  const input = useSettledOrderInput();
  const saved = order && !changed ? order : null;
  const pulledAt = useAtomValue(pulledAtAtom);

  const { data: preview } = useQuery({
    ...orpc.orders.preview.queryOptions({
      input,
      // The hub prices it at the config it has: a config it pulls prices the cart again.
      queryKey: [...orpc.orders.preview.queryKey({ input }), pulledAt],
    }),
    enabled: !saved && input.items.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const lines: PricedLine[] = saved ? saved.items : (preview?.lines ?? []);
  const byId = new Map(lines.map((line) => [line.id, line]));

  // The cashier's direct discount is a percent of the lines at the store's prices.
  const directBase = lines.reduce(
    (sum, line) => sum + Math.round(line.quantity * line.unitPrice),
    0,
  );

  return {
    total: cart.length ? (saved?.totalAmount ?? preview?.total ?? listTotal) : 0,
    lineOf: (item: { id?: string; key: string }) => byId.get(item.id ?? item.key),
    /** What the cashier's direct discount is a percent of: the shelf total until the hub prices it. */
    directBase: lines.length ? directBase : listTotal,
  };
};
