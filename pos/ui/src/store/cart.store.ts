import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { v4 as uuid } from 'uuid';
import type { Product } from '@/lib/types';
import { recordCartAuditAtom } from './cartAudit.store';

/** A line of the cart: what the till will save, with the id of the order line it came from. */
export interface CartItem {
  /** The cart's own key for the line. */
  key: string;
  /** The saved order line's id, once saved. */
  id?: string;
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  description: string;
}

export const cartAtom = atomWithStorage<CartItem[]>('cart', []);

/** The order the till has open, if it has been saved. */
export const activeOrderIdAtom = atomWithStorage<string | null>('activeOrderId', null);

/** Whether the cart has changes the hub doesn't have yet. */
export const cartChangedAtom = atomWithStorage('cartChanged', false);

/** The cart's total at its lines' prices, before what the hub takes off them. */
export const cartTotalAtom = atom((get) =>
  get(cartAtom).reduce((sum, item) => sum + Math.round(item.quantity * item.unitPrice), 0),
);

const nameOf = (product: Product) => `${product.code} - ${product.name}`;

/** More of the product: on its open line, else a new line at the top. */
export const addToCartAtom = atom(null, (get, set, product: Product, count: number) => {
  const cart = get(cartAtom);

  const open = cart.find((item) => item.productId === product.id && !item.description);

  set(cartChangedAtom, true);

  if (open) {
    set(cartAtom, [
      { ...open, quantity: open.quantity + count },
      ...cart.filter((item) => item.key !== open.key),
    ]);

    return;
  }

  set(cartAtom, [
    {
      key: uuid(),
      productId: product.id,
      name: nameOf(product),
      unitPrice: product.price,
      quantity: count,
      description: '',
    },
    ...cart,
  ]);
});

/** Changes a line; a quantity below what is left (0, or -1 with fractions) removes it. */
export const updateCartAtom = atom(
  null,
  (
    get,
    set,
    change: Pick<CartItem, 'key'> & Partial<Pick<CartItem, 'quantity' | 'description'>>,
  ) => {
    const { key, ...fields } = change;
    const before = get(cartAtom);

    const after =
      fields.quantity !== undefined && fields.quantity <= 0
        ? before.filter((item) => item.key !== key)
        : before.map((item) => (item.key === key ? { ...item, ...fields } : item));

    set(recordCartAuditAtom, { orderId: get(activeOrderIdAtom), before, after });
    set(cartChangedAtom, true);
    set(cartAtom, after);
  },
);

/** Takes the picked lines off the cart at once, as their change log records. */
export const removeFromCartAtom = atom(null, (get, set, keys: string[]) => {
  const before = get(cartAtom);
  const after = before.filter((item) => !keys.includes(item.key));

  if (after.length === before.length) return;

  set(recordCartAuditAtom, { orderId: get(activeOrderIdAtom), before, after });
  set(cartChangedAtom, true);
  set(cartAtom, after);
});
