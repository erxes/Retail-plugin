import { EventPublisher } from '@orpc/server';

/** What changed on a POS: its devices refetch the orders they show. */
export interface Change {
  /** Counts the hub's changes, so a device tells two alike apart. */
  seq: number;
  posId: string;
  orderId: string;
  /** An order saved, paid or moved along; one of its lines moved along in the kitchen. */
  kind: 'order' | 'item';
}

/** The hub's live changes; `orders.watch` streams them to each device over server-sent events. */
export const changes = new EventPublisher<{ change: Change }>({ maxBufferedEvents: 50 });

let seq = 0;

export const announce = (change: Omit<Change, 'seq'>) => {
  seq += 1;
  changes.publish('change', { ...change, seq });
};
