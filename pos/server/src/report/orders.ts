import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '#/db/client.ts';
import { orderItems, orders } from '#/db/schema.ts';

/** Which of an order's dates the report's range is of, as the old report offered. */
const DATE_TYPES = ['paid', 'created', 'modified', 'due', 'close', 'return'] as const;

type DateType = (typeof DATE_TYPES)[number];

/** The report's range, which of the orders' dates it is of, and the cashiers it is for. */
export const ReportRange = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  dateType: z.enum(DATE_TYPES).default('paid'),
  userIds: z.array(z.string()).max(100).default([]),
});

const inRange = (dateType: DateType, from: Date, to: Date): SQL | undefined => {
  switch (dateType) {
    case 'created':
      return and(gte(orders.createdAt, from), lte(orders.createdAt, to));
    case 'modified':
      return and(gte(orders.updatedAt, from), lte(orders.updatedAt, to));
    case 'due':
      return and(isNotNull(orders.dueAt), gte(orders.dueAt, from), lte(orders.dueAt, to));
    // Closed: done and paid; the hub closes an order when it is both.
    case 'close':
      return and(
        eq(orders.status, 'complete'),
        isNotNull(orders.paidAt),
        gte(orders.updatedAt, from),
        lte(orders.updatedAt, to),
      );
    // Returns keep their date in the return info; they are picked below.
    case 'return':
      return eq(orders.status, 'return');
    case 'paid':
      return and(
        isNotNull(orders.paidAt),
        ne(orders.status, 'return'),
        gte(orders.paidAt, from),
        lte(orders.paidAt, to),
      );
  }
};

/**
 * The POS's orders whose `dateType` date is in the range, with their lines. Asked for some
 * cashiers, it keeps theirs and the orders no cashier took, as the old report did.
 */
export const reportOrders = async (
  posId: string,
  { dateType, from, to, userIds }: z.infer<typeof ReportRange>,
) => {
  const found = (
    await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.posId, posId),
          inRange(dateType, from, to),
          userIds.length ? or(inArray(orders.userId, userIds), isNull(orders.userId)) : undefined,
        ),
      )
  ).filter((order) => {
    if (dateType !== 'return') return true;

    const returnedAt = order.returnInfo ? new Date(order.returnInfo.returnedAt) : null;

    return returnedAt !== null && returnedAt >= from && returnedAt <= to;
  });

  const items = found.length
    ? await db
        .select()
        .from(orderItems)
        .where(
          inArray(
            orderItems.orderId,
            found.map((order) => order.id),
          ),
        )
    : [];

  return { orders: found, items };
};
