import { and, eq, gt, isNotNull, lte, type SQL } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';

/**
 * What a cashier's paid orders took by payment type after `after` (where their last cash-up
 * ended) up to `endAt`, less what returns gave back, as the old client netted them: cash given
 * back for a sale paid by card leaves the card's takings whole and takes the cash below zero.
 * `first` is when the earliest of those orders was paid.
 */
export const takingsOf = async (
  tx: Tx,
  { posId, userId, after, endAt }: { posId: string; userId: string; after?: Date; endAt: Date },
) => {
  const conditions: SQL[] = [
    eq(orders.posId, posId),
    eq(orders.userId, userId),
    isNotNull(orders.paidAt),
    lte(orders.paidAt, endAt),
  ];

  if (after) conditions.push(gt(orders.paidAt, after));

  const paid = await tx
    .select({
      cash: orders.cashAmount,
      mobile: orders.mobileAmount,
      other: orders.paidAmounts,
      back: orders.returnInfo,
      paidAt: orders.paidAt,
    })
    .from(orders)
    .where(and(...conditions));

  const byType = new Map<string, number>();
  const add = (type: string, amount: number) => byType.set(type, (byType.get(type) ?? 0) + amount);

  for (const order of paid) {
    add('cash', order.cash - (order.back?.cashAmount ?? 0));
    add('mobile', order.mobile);

    for (const one of order.other) add(one.type, one.amount);

    for (const one of order.back?.paidAmounts ?? []) add(one.type, -one.amount);
  }

  const first = paid
    .flatMap((order) => (order.paidAt ? [order.paidAt] : []))
    .reduce<Date | null>(
      (earliest, paidAt) => (earliest && earliest <= paidAt ? earliest : paidAt),
      null,
    );

  return { byType: new Map([...byType].filter(([, amount]) => amount !== 0)), first };
};
