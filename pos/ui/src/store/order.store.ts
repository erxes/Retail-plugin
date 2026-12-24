import { format } from 'date-fns';
import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import type { Order, OrderType } from '@/lib/types';
import { activeOrderIdAtom, cartAtom, cartChangedAtom } from './cart.store';
import { draftIdAtom } from './cartAudit.store';
import { checkoutDialogOpenAtom, currentPaymentTypeAtom } from './ui.store';

export const orderTypeAtom = atomWithStorage<OrderType>('orderType', 'take');
export const descriptionAtom = atomWithStorage('orderDescription', '');
export const dueAtAtom = atomWithStorage('dueAt', '');

export const directDiscountAtom = atomWithStorage('directDiscount', 0);
export const directIsAmountAtom = atomWithStorage('directIsAmount', false);

export interface Buyer {
  id: string;
  kind: 'customer' | 'company';
  name: string;
  code?: string | null;
}

export const buyerAtom = atomWithStorage<Buyer | null>('buyer', null);

/** The change of the last cash sale: what the buyer gave and gets back, until the next sale. */
export interface Change {
  orderId: string;
  given: number;
  back: number;
}

export const changeAtom = atomWithStorage<Change | null>('lastChange', null);

export const setInitialAtom = atom(null, (_get, set, firstType?: OrderType) => {
  set(cartAtom, []);
  set(cartChangedAtom, false);
  set(activeOrderIdAtom, null);
  set(draftIdAtom, null);
  set(orderTypeAtom, firstType ?? 'take');
  set(descriptionAtom, '');
  set(dueAtAtom, '');
  set(directDiscountAtom, 0);
  set(buyerAtom, null);
  set(checkoutDialogOpenAtom, false);
  set(currentPaymentTypeAtom, null);
});

export const forgetOrderAtom = atom(null, (get, set) => {
  const cart = get(cartAtom);

  set(activeOrderIdAtom, null);
  set(
    cartAtom,
    cart.map(({ id: _id, ...item }) => item),
  );

  return new Map(cart.flatMap((item) => (item.id ? [[item.id, item.key]] : [])));
});

export const openOrderAtom = atom(null, (get, set, order: Order) => {
  const known = new Map(get(cartAtom).flatMap((item) => (item.id ? [[item.id, item.key]] : [])));
  const lines = order.items;
  const sameOrder = get(activeOrderIdAtom) === order.id || !get(activeOrderIdAtom);
  const drafts = sameOrder && get(cartAtom).length === lines.length ? get(cartAtom) : [];

  set(activeOrderIdAtom, order.id);
  set(draftIdAtom, null);
  set(orderTypeAtom, order.type);
  set(descriptionAtom, order.description ?? '');
  // The field keeps the local time it shows, as `new Date(dueAt)` reads it back on save; an ISO
  // string is UTC and moved the time by the offset each time the order opened.
  set(dueAtAtom, order.dueAt ? format(order.dueAt, "yyyy-MM-dd'T'HH:mm") : '');
  set(directDiscountAtom, order.directDiscount);

  if (order.directDiscount) set(directIsAmountAtom, order.directIsAmount);

  set(
    buyerAtom,
    order.buyerId && (order.buyerType === 'customer' || order.buyerType === 'company')
      ? { id: order.buyerId, kind: order.buyerType, name: order.buyerName ?? '' }
      : null,
  );
  set(cartChangedAtom, false);
  set(
    cartAtom,
    lines.map((item, index) => ({
      key: known.get(item.id) ?? drafts[index]?.key ?? item.id,
      id: item.id,
      productId: item.productId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      description: item.description ?? '',
    })),
  );
});
