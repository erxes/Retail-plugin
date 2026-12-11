import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import type { Tx } from '#/db/client.ts';
import { coupons } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { settleCredit } from '#/modules/credit/ledger.ts';
import { couponDiscount } from '#/modules/loyalty/coupons.ts';
import { settlePoints } from '#/modules/loyalty/points.ts';
import { lockLedger } from '#/modules/stock/post.ts';
import { settle, type Wanted } from '#/modules/stock/referenced.ts';
import { reserve } from '#/modules/stock/reservations.ts';
import type { orderWithLines } from './orders.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

export const referenceOf = (order: Pick<Order, 'kind' | 'id'>) => ({
  referenceType: `retail.${order.kind}_order`,
  referenceId: order.id,
});

const goodsOf = (order: Order): Wanted[] =>
  [...Map.groupBy(order.lines, (line) => line.productId)].map(([productId, lines]) => ({
    branchId: order.branchId,
    productId,
    quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
  }));

const holds = (order: Order) => order.status === 'confirmed' || order.status === 'paid';

const checkCoupon = async (tx: Tx, order: Order, held: boolean) => {
  if (!order.couponId || !holds(order) || held) return;

  const [coupon] = await tx
    .select({ code: coupons.code })
    .from(coupons)
    .where(eq(coupons.id, order.couponId));

  if (!coupon) throw new ORPCError('NOT_FOUND', { message: 'No such coupon' });

  await couponDiscount(tx, { code: coupon.code, subtotal: order.subtotal, orderId: order.id });
};

export const syncOrder = async (tx: Tx, orgId: string, order: Order, from?: Order['status']) => {
  const reference = referenceOf(order);
  const note = `${order.kind === 'pos' ? 'POS order' : 'Rep order'} ${order.number}`;
  const goods = goodsOf(order);

  await checkCoupon(tx, order, from === 'confirmed' || from === 'paid');
  await lockLedger(tx, orgId);
  await reserve(tx, orgId, { ...reference, note }, order.status === 'draft' ? goods : []);

  const shortages = await settle(tx, orgId, {
    ...reference,
    wanted: holds(order) ? goods : [],
    documentDate:
      (holds(order) ? (order.paidAt ?? order.confirmedAt) : order.closedAt) ?? new Date(),
    note,
    userId: order.createdBy,
  });

  await settlePoints(tx, orgId, order);
  await settleCredit(tx, orgId, order);

  if (shortages.length > 0)
    logger.warn({ orgId, orderId: order.id, shortages }, 'order took stock below 0');
};
