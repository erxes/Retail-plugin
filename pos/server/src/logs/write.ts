import type { Tx } from '#/db/client.ts';
import { orderLogs } from '#/db/schema.ts';
import type { OrderDetail } from '#/orders/queries.ts';
import type { LogChange, LogItem } from './shapes.ts';

// Who changed an order, a cart or a cash-up, and what: written in the change's own transaction.

/** The order fields a log compares; the lines are compared as a whole. */
const ORDER_FIELDS = [
  'type',
  'status',
  'description',
  'dueAt',
  'buyerName',
  'totalAmount',
  'directDiscount',
  'directIsAmount',
  'coupon',
  'billType',
  'registerNumber',
  'returnInfo',
] as const satisfies (keyof OrderDetail)[];

/** A field as a log says it: a coupon by its code. */
const valueOf = (order: OrderDetail | null, field: (typeof ORDER_FIELDS)[number]) =>
  (field === 'coupon' ? order?.coupon?.code : order?.[field]) ?? null;

const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/** The order's lines as a log keeps them. */
const itemsOf = (order: OrderDetail | null): LogItem[] =>
  (order?.items ?? []).map(
    ({ id, productId, name, quantity, unitPrice, discount, description }) => ({
      id,
      productId,
      name,
      quantity,
      unitPrice,
      discount,
      description,
    }),
  );

/** What differs between two states of an order: none before it was made, none once deleted. */
const orderChanges = (before: OrderDetail | null, after: OrderDetail | null) => {
  const fields: LogChange[] = ORDER_FIELDS.flatMap((field) => {
    const oldValue = valueOf(before, field);
    const newValue = valueOf(after, field);

    return same(oldValue, newValue) ? [] : [{ field, oldValue, newValue }];
  });

  const oldItems = itemsOf(before);
  const newItems = itemsOf(after);

  return same(oldItems, newItems)
    ? fields
    : [...fields, { field: 'items', oldValue: oldItems, newValue: newItems }];
};

/** The lines a cart change took off or lessened. */
export const itemActions = (before: LogItem[], after: LogItem[]) =>
  before.flatMap((item) => {
    const kept = after.find((one) => one.id === item.id);

    if (kept && kept.quantity >= item.quantity) return [];

    return [
      {
        itemId: item.id,
        productId: item.productId,
        productName: item.name,
        action: kept ? 'reduced' : 'removed',
        beforeCount: item.quantity,
        afterCount: kept?.quantity ?? 0,
      },
    ];
  });

/** A change to write: an id and time of its own, or the hub's. */
type Log = Omit<typeof orderLogs.$inferInsert, 'changes' | 'id' | 'occurredAt'> & {
  changes: LogChange[];
  id?: string;
  occurredAt?: Date;
};

/** Writes a change, once: a log sent again with its id records nothing more. */
export const writeLog = (tx: Tx, { id, occurredAt, ...log }: Log) =>
  tx
    .insert(orderLogs)
    .values({ ...log, id: id ?? crypto.randomUUID(), occurredAt: occurredAt ?? new Date() })
    .onConflictDoNothing();

/** Logs an order saved, cancelled or returned, when anything changed. */
export const logOrder = async (
  tx: Tx,
  change: Pick<Log, 'posId' | 'userId' | 'action'> & {
    before: OrderDetail | null;
    after: OrderDetail | null;
  },
) => {
  const changes = orderChanges(change.before, change.after);
  const order = change.after ?? change.before;

  if (!changes.length || !order) return;

  await writeLog(tx, {
    posId: change.posId,
    userId: change.userId,
    action: change.action,
    source: 'order',
    orderId: order.id,
    orderNumber: order.number,
    changes,
  });
};
