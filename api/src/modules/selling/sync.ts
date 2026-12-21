import type { StockMoveLine } from '@erxes/core-contract';
import { and, eq, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { afterCommit, type Tx, withOrg } from '#/db/client.ts';
import { coupons, ORDER_KEPT, ORDER_SHIPPED, orders, returnLines, returns } from '#/db/schema.ts';
import { settleCredit } from '#/modules/credit/ledger.ts';
import { couponDiscount } from '#/modules/loyalty/coupons.ts';
import { settlePoints } from '#/modules/loyalty/points.ts';
import { leavesOf } from '#/modules/places/leaves.ts';
import {
  clockVersion,
  type Moves,
  queueStock,
  replaceStock,
  sendLater,
  type StockDoc,
} from '#/modules/stock/send.ts';
import { orderWithLines } from './rows.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

type Status = Order['status'];

type Line = Order['lines'][number];

export const referenceOf = (order: Pick<Order, 'kind' | 'id'>) => ({
  referenceType: `retail.${order.kind}_order`,
  referenceId: order.id,
});

/** The order's stock document in core: `rep_order`, `pos_order` and the like, by its id. */
export const stockDocOf = (order: Pick<Order, 'kind' | 'id'>) => ({
  docType: `${order.kind}_order`,
  docId: order.id,
});

/** Retail's order kinds as core's stock documents name them. */
export const isOrderDoc = (docType: string) => docType.endsWith('_order');

const among = (statuses: readonly Status[], status: Status | undefined) =>
  status !== undefined && statuses.includes(status);

/** A draft holds its goods, and an accepted order until it ships. */
const holds = (status: Status) => status === 'draft' || status === 'accepted';

const shipped = (status: Status) => among(ORDER_SHIPPED, status);

/** What lines ask of each product at each place: summed, the empty ones left out. */
const byPlace = (lines: { branchId: string; productId: string; quantity: number }[]) =>
  [...Map.groupBy(lines, (line) => `${line.branchId}/${line.productId}`).values()].flatMap(
    (same) => {
      const [first] = same;
      const quantity = same.reduce((sum, line) => sum + line.quantity, 0);

      return first && quantity > 0
        ? [{ branchId: first.branchId, productId: first.productId, quantity }]
        : [];
    },
  );

/** What received returns brought back to stock, by the order line it came from. */
const restocked = async (tx: Tx, orderId: string) =>
  new Map(
    (
      await tx
        .select({
          orderLineId: returnLines.orderLineId,
          quantity: sql`sum(${returnLines.quantity})`.mapWith(Number),
        })
        .from(returnLines)
        .innerJoin(returns, eq(returns.id, returnLines.returnId))
        .where(
          and(
            eq(returns.orderId, orderId),
            eq(returns.status, 'received'),
            eq(returnLines.restock, true),
          ),
        )
        .groupBy(returnLines.orderLineId)
    ).map((row) => [row.orderLineId, row.quantity]),
  );

/** A delivered transfer's goods, brought in at the destination's gates. */
const arrivals = async (tx: Tx, order: Order) => {
  if (order.kind !== 'transfer' || order.status !== 'delivered' || !order.toBranchId) return [];

  const leafOf = await leavesOf(
    tx,
    order.toBranchId,
    order.lines.map((line) => line.productId),
  );

  return byPlace(order.lines.map((line) => ({ ...line, branchId: leafOf(line.productId) }))).map(
    ({ quantity, ...place }): StockMoveLine => ({ ...place, count: quantity }),
  );
};

/**
 * What an order moves now, as its status wants: a draft or accepted order holds its goods at
 * their gates, a shipped one has taken them (less what returns brought back), a delivered
 * transfer has brought them in at its destination.
 */
const orderMoves = async (tx: Tx, orderId: string): Promise<Moves> => {
  const order = await orderWithLines(tx, orderId);
  const back = shipped(order.status) ? await restocked(tx, order.id) : new Map<string, number>();

  const atGate = (line: Line) => ({
    branchId: line.gateBranchId,
    productId: line.productId,
    quantity: line.quantity - (back.get(line.id) ?? 0),
  });

  const goods = byPlace(order.lines.map(atGate));

  return {
    date: order.closedAt ?? order.deliveredAt ?? order.shippedAt ?? order.createdAt,
    lines: [
      ...(holds(order.status)
        ? goods.map(({ quantity, ...place }): StockMoveLine => ({ ...place, soonOut: quantity }))
        : []),
      ...(shipped(order.status)
        ? goods.map(({ quantity, ...place }): StockMoveLine => ({ ...place, count: -quantity }))
        : []),
      ...(await arrivals(tx, order)),
    ],
  };
};

/** Sends an order's stock document as its saved rows make it now; a deleted draft moves nothing. */
export const sendOrderStock = async (orgId: string, doc: StockDoc) => {
  const { version, moves } = await withOrg(orgId, async (tx) => {
    const [found] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, doc.docId));

    return {
      version: await clockVersion(tx),
      moves: found ? await orderMoves(tx, doc.docId) : { lines: [], date: new Date() },
    };
  });

  return replaceStock(orgId, { ...doc, version, ...moves });
};

/** The order's stock goes to core once its transaction commits; its job sends it again if not. */
export const sendOrderLater = async (tx: Tx, orgId: string, order: Pick<Order, 'kind' | 'id'>) => {
  await queueStock(tx, orgId, stockDocOf(order));

  afterCommit(
    tx,
    sendLater(() => sendOrderStock(orgId, stockDocOf(order)), { orgId, ...stockDocOf(order) }),
  );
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
 * Brings the stock, points and credit an order has to what its status wants. Its stock is core's:
 * the order's document goes there after the commit. Running it twice changes nothing.
 */
export const syncOrder = async (tx: Tx, orgId: string, order: Order, from?: Status) => {
  await checkCoupon(tx, order, from);
  await sendOrderLater(tx, orgId, order);
  await settlePoints(tx, orgId, order);
  await settleCredit(tx, orgId, order);
};
