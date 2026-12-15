import { useAtomValue } from 'jotai';
import type { Inputs } from '@retail/pos-server';
import { useDebounce } from 'use-debounce';
import { activeOrderIdAtom, cartAtom } from '@/store/cart.store';
import {
  buyerAtom,
  descriptionAtom,
  directDiscountAtom,
  directIsAmountAtom,
  dueAtAtom,
  orderTypeAtom,
} from '@/store/order.store';

export const useOrderInput = () => {
  const cart = useAtomValue(cartAtom);
  const id = useAtomValue(activeOrderIdAtom);
  const type = useAtomValue(orderTypeAtom);
  const description = useAtomValue(descriptionAtom);
  const dueAt = useAtomValue(dueAtAtom);
  const buyer = useAtomValue(buyerAtom);
  const directDiscount = useAtomValue(directDiscountAtom);
  const directIsAmount = useAtomValue(directIsAmountAtom);

  return {
    id: id ?? undefined,
    type,
    description: description || null,
    dueAt: dueAt ? new Date(dueAt) : null,
    buyerType: buyer?.kind ?? null,
    buyerId: buyer?.id ?? null,
    buyerName: buyer?.name ?? null,
    directDiscount,
    directIsAmount,
    items: cart.map((item) => ({
      id: item.id ?? item.key,
      productId: item.productId,
      quantity: item.quantity,
      description: item.description || null,
    })),
  } satisfies Inputs['orders']['save'];
};

const sameJson = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

export const useSettledOrderInput = () => {
  const typed = useOrderInput();
  const [settled] = useDebounce(typed, 200, { equalityFn: sameJson });

  return settled;
};
