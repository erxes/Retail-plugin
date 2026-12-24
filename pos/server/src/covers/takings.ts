import { and, eq, gt, isNotNull, lte } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';

/**
 * What a return gave back and when, and the cashier whose cash it came from: the order's own for
 * one kept before the till asked.
 */
export const givenBack = ({
  userId,
  returnInfo,
}: Pick<typeof orders.$inferSelect, 'userId' | 'returnInfo'>) =>
  returnInfo && {
    cash: returnInfo.cashAmount,
    other: returnInfo.paidAmounts,
    givenBy: returnInfo.givenBy ?? userId,
    at: new Date(returnInfo.returnedAt),
  };

interface Period {
  posId: string;
  userId: string;
  /** Where the cashier's last cash-up ended. */
  after?: Date;
  endAt: Date;
}

/** The returns the cashier's cash gave back in the period, whoever had sold them. */
const returnsOf = async (tx: Tx, { posId, userId, after, endAt }: Period) => {
  const returned = await tx
    .select({ userId: orders.userId, returnInfo: orders.returnInfo })
    .from(orders)
    .where(and(eq(orders.posId, posId), eq(orders.status, 'return')));

  return returned
    .flatMap((order) => givenBack(order) ?? [])
    .filter((back) => back.givenBy === userId && back.at <= endAt && (!after || back.at > after));
};

/**
 * What a cashier's cash took in the period by payment type: their paid orders, less what returns
 * gave back from it. Cash given back for a sale paid by card leaves the card's takings whole and
 * takes the cash below zero. `first` is when the earliest of these was.
 */
export const takingsOf = async (tx: Tx, period: Period) => {
  const { posId, userId, after, endAt } = period;

  const paid = await tx
    .select({
      cash: orders.cashAmount,
      mobile: orders.mobileAmount,
      other: orders.paidAmounts,
      paidAt: orders.paidAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.posId, posId),
        eq(orders.userId, userId),
        isNotNull(orders.paidAt),
        after ? gt(orders.paidAt, after) : undefined,
        lte(orders.paidAt, endAt),
      ),
    );

  const back = await returnsOf(tx, period);
  const byType = new Map<string, number>();
  const add = (type: string, amount: number) => byType.set(type, (byType.get(type) ?? 0) + amount);

  for (const order of paid) {
    add('cash', order.cash);
    add('mobile', order.mobile);

    for (const one of order.other) add(one.type, one.amount);
  }

  for (const one of back) {
    add('cash', -one.cash);

    for (const { type, amount } of one.other) add(type, -amount);
  }

  const first = [...paid.flatMap(({ paidAt }) => paidAt ?? []), ...back.map(({ at }) => at)].reduce<
    Date | undefined
  >((earliest, at) => (earliest && earliest <= at ? earliest : at), undefined);

  return { byType: new Map([...byType].filter(([, amount]) => amount !== 0)), first };
};
