import type { Inputs } from '@retail/pos-server';
import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { v4 as uuid } from 'uuid';
import type { CartItem } from './cart.store';
import { currentPosIdAtom, currentUserAtom } from './config.store';

/** A cart line as its change log keeps it. */
type CartLogItem = Inputs['logs']['cart']['beforeItems'][number];

/** Lines the cashier took off or lessened, kept on the device until the hub has them. */
export interface CartAuditEvent {
  id: string;
  cartId: string;
  orderId?: string;
  actorId: string;
  posId: string;
  occurredAt: string;
  beforeItems: CartLogItem[];
  afterItems: CartLogItem[];
}

const logItems = (items: CartItem[]): CartLogItem[] =>
  items.map((item) => ({
    id: item.id ?? item.key,
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discount: 0,
    description: item.description || null,
  }));

/** The till's own id for the cart while it isn't saved, so its changes group together. */
export const draftCartIdAtom = atomWithStorage<string | null>('posDraftCartId', null);

/** Cart changes waiting to reach the hub: kept until it takes them, so none is lost. */
export const cartAuditQueueAtom = atomWithStorage<CartAuditEvent[]>('posCartAuditQueue', []);

/**
 * Keeps a change that took a line off the cart or lessened it, as the old till did, so admins see
 * what a cashier removed after showing it to the customer.
 */
export const recordCartAuditAtom = atom(
  null,
  (get, set, change: { orderId: string | null; before: CartItem[]; after: CartItem[] }) => {
    const reduced = change.before.some((item) => {
      const kept = change.after.find((next) => next.key === item.key);

      return !kept || kept.quantity < item.quantity;
    });

    const actorId = get(currentUserAtom)?.id;
    const posId = get(currentPosIdAtom);

    if (!reduced || !actorId || !posId) return;

    const draftId = get(draftCartIdAtom) ?? uuid();

    set(draftCartIdAtom, draftId);
    set(cartAuditQueueAtom, [
      ...get(cartAuditQueueAtom),
      {
        id: uuid(),
        cartId: change.orderId ? `order:${change.orderId}` : draftId,
        orderId: change.orderId ?? undefined,
        actorId,
        posId,
        occurredAt: new Date().toISOString(),
        beforeItems: logItems(change.before),
        afterItems: logItems(change.after),
      },
    ]);
  },
);
