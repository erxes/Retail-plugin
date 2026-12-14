import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import type { Tx } from '#/db/client.ts';
import { coupons, ORDER_KEPT, ORDER_SHIPPED, pickLines, pickLists } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { settleCredit } from '#/modules/credit/ledger.ts';
import { couponDiscount } from '#/modules/loyalty/coupons.ts';
import { settlePoints } from '#/modules/loyalty/points.ts';
import { leavesOf } from '#/modules/places/leaves.ts';
import { lockLedger } from '#/modules/stock/post.ts';
import { settle, type Wanted } from '#/modules/stock/referenced.ts';
import { reserve } from '#/modules/stock/reservations.ts';
import type { orderWithLines } from './orders.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

type Status = Order['status'];

type Line = Order['lines'][number];

const NOTES: Record<Order['kind'], string> = {
  pos: 'POS order',
  rep: 'Rep order',
  portal: 'Shop order',
  transfer: 'Transfer order',
};

/** What leaves stock as sold, by the reference its documents carry. */
export const SALE_REFERENCES = ['retail.pos_order', 'retail.rep_order', 'retail.portal_order'];

export const TRANSFER_REFERENCE = 'retail.transfer_order';

export const referenceOf = (order: Pick<Order, 'kind' | 'id'>) => ({
  referenceType: `retail.${order.kind}_order`,
  referenceId: order.id,
});

const among = (statuses: readonly Status[], status: Status | undefined) =>
  status !== undefined && statuses.includes(status);

/** A draft holds its goods, and an accepted order until it ships. */
const holds = (status: Status) => status === 'draft' || status === 'accepted';

export const shipped = (status: Status) => among(ORDER_SHIPPED, status);

/** Where each line's goods are: its pick list's gate, else where the product sits now. */
export const lineLeaves = async (tx: Tx, order: Order) => {
  const picked = await tx
    .select({ orderLineId: pickLines.orderLineId, gateBranchId: pickLists.gateBranchId })
    .from(pickLines)
    .innerJoin(pickLists, eq(pickLists.id, pickLines.pickListId))
    .where(eq(pickLists.orderId, order.id));

  const gates = new Map(picked.map((row) => [row.orderLineId, row.gateBranchId]));

  const leafOf = await leavesOf(
    tx,
    order.branchId,
    order.lines.map((line) => line.productId),
  );

  return (line: Line) => gates.get(line.id) ?? leafOf(line.productId);
};

export const goodsOf = (lines: Line[], leafOf: (line: Line) => string, sign = 1): Wanted[] =>
  [
    ...Map.groupBy(
      lines.filter((line) => line.quantity > 0),
      (line) => `${leafOf(line)}/${line.productId}`,
    ).values(),
  ].flatMap((same) => {
    const [first] = same;

    return first
      ? [
          {
            branchId: leafOf(first),
            productId: first.productId,
            quantity: sign * same.reduce((sum, line) => sum + line.quantity, 0),
          },
        ]
      : [];
  });

/** A delivered transfer's goods, brought in at the destination's gates. */
const arrivals = async (tx: Tx, order: Order) => {
  if (order.kind !== 'transfer' || order.status !== 'delivered' || !order.toBranchId) return [];

  const leafOf = await leavesOf(
    tx,
    order.toBranchId,
    order.lines.map((line) => line.productId),
  );

  return goodsOf(order.lines, (line) => leafOf(line.productId), -1);
};

const checkCoupon = async (tx: Tx, order: Order, from: Status | undefined) => {
  if (!order.couponId || !among(ORDER_KEPT, order.status) || among(ORDER_KEPT, from)) return;

  const [coupon] = await tx
    .select({ code: coupons.code })
    .from(coupons)
    .where(eq(coupons.id, order.couponId));

  if (!coupon) throw new ORPCError('NOT_FOUND', { message: 'No such coupon' });

  await couponDiscount(tx, { code: coupon.code, subtotal: order.subtotal, orderId: order.id });
};

/**
 * Brings the stock, points and credit an order has to what its status wants: a draft or
 * accepted order holds its goods at their gates, a shipped one has taken them, a delivered
 * transfer has brought them in at its destination. Running it twice changes nothing.
 */
export const syncOrder = async (tx: Tx, orgId: string, order: Order, from?: Status) => {
  const reference = referenceOf(order);
  const note = `${NOTES[order.kind]} ${order.number}`;
  const goods = goodsOf(order.lines, await lineLeaves(tx, order));

  await checkCoupon(tx, order, from);
  await lockLedger(tx, orgId);
  await reserve(tx, orgId, { ...reference, note }, holds(order.status) ? goods : []);

  const shortages = await settle(tx, orgId, {
    ...reference,
    wanted: [...(shipped(order.status) ? goods : []), ...(await arrivals(tx, order))],
    documentDate: order.closedAt ?? order.deliveredAt ?? order.shippedAt ?? new Date(),
    note,
    userId: order.createdBy,
  });

  await settlePoints(tx, orgId, order);
  await settleCredit(tx, orgId, order);

  if (shortages.length > 0)
    logger.warn({ orgId, orderId: order.id, shortages }, 'order took stock below 0');
};
