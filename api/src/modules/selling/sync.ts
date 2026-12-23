import type { StockMoveLine } from '@erxes/core-contract';
import { and, eq, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { afterCommit, type Tx, withOrg } from '#/db/client.ts';
import { coupons, ORDER_KEPT, ORDER_SHIPPED, orders, returnLines, returns } from '#/db/schema.ts';
import { settleCredit } from '#/modules/credit/ledger.ts';
import { couponDiscount } from '#/modules/loyalty/coupons.ts';
import { settlePoints } from '#/modules/loyalty/points.ts';
import { arrivalsOf, spotOf } from '#/modules/stock/moves.ts';
import {
  clockVersion,
  queueStock,
  replaceStock,
  sendLater,
  type StockDoc,
} from '#/modules/stock/send.ts';
import { orderWithLines } from './rows.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

type Status = Order['status'];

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

/** What lines come to per product, the empty ones left out. */
const byProduct = (lines: { productId: string; quantity: number }[]) =>
  [...Map.groupBy(lines, (line) => line.productId)].flatMap(([productId, same]) => {
    const quantity = Math.round(same.reduce((sum, line) => sum + line.quantity, 0) * 1000) / 1000;

    return quantity > 0 ? [{ productId, quantity }] : [];
  });

/**
 * What the order's received returns did with its goods, by order line: what a keeper counted
 * back in for sale, and what is still on its way back to be counted.
 */
const returnedOf = async (tx: Tx, orderId: string) => {
  const rows = await tx
    .select({
      orderLineId: returnLines.orderLineId,
      back: sql`coalesce(sum(${returnLines.restocked}), 0)`.mapWith(Number),
      coming:
        sql`coalesce(sum(${returnLines.quantity}) filter (where ${returns.checkedAt} is null and ${returnLines.restock}), 0)`.mapWith(
          Number,
        ),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(and(eq(returns.orderId, orderId), eq(returns.status, 'received')))
    .groupBy(returnLines.orderLineId);

  return {
    back: new Map(rows.map((row) => [row.orderLineId, row.back])),
    coming: new Map(rows.map((row) => [row.orderLineId, row.coming])),
  };
};

interface OrderMoves {
  date: Date;
  lines: StockMoveLine[];
  /** A received transfer's goods come in where it went, in the lots they left in. */
  arrive: {
    to: { branchId: string; departmentId: string | null };
    arrived: Map<string, number>;
  } | null;
}

/**
 * What an order moves now, as its status wants: a draft or accepted order holds its goods in its
 * place, a shipped one has taken them (less what returns brought back; what is on its way back is
 * coming in), a transfer on the road is coming in at its destination, a received one is there.
 */
const orderMoves = async (tx: Tx, orderId: string): Promise<OrderMoves> => {
  const order = await orderWithLines(tx, orderId);
  const from = spotOf(order.branchId, order.departmentId);
  const out = shipped(order.status) ? await returnedOf(tx, order.id) : null;

  const left = byProduct(
    order.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity - (out?.back.get(line.id) ?? 0),
    })),
  );

  const coming = byProduct(
    order.lines.map((line) => ({
      productId: line.productId,
      quantity: out?.coming.get(line.id) ?? 0,
    })),
  );

  const to = order.toBranchId ? spotOf(order.toBranchId, order.toDepartmentId) : null;
  const transfer = order.kind === 'transfer' && to !== null;

  return {
    date: order.closedAt ?? order.deliveredAt ?? order.shippedAt ?? order.createdAt,
    lines: [
      ...(holds(order.status)
        ? left.map((line): StockMoveLine => ({
            ...from,
            productId: line.productId,
            soonOut: line.quantity,
          }))
        : []),
      ...(shipped(order.status)
        ? left.map((line): StockMoveLine => ({
            ...from,
            productId: line.productId,
            count: -line.quantity,
          }))
        : []),
      ...coming.map((line): StockMoveLine => ({
        ...from,
        productId: line.productId,
        soonIn: line.quantity,
      })),
      ...(transfer && order.status === 'shipped'
        ? left.map((line): StockMoveLine => ({
            ...to,
            productId: line.productId,
            soonIn: line.quantity,
          }))
        : []),
    ],
    arrive:
      transfer && order.status === 'delivered' && order.toBranchId
        ? {
            to: { branchId: order.toBranchId, departmentId: order.toDepartmentId },
            arrived: new Map(
              byProduct(
                order.lines.map((line) => ({
                  productId: line.productId,
                  quantity: line.receivedQuantity ?? line.quantity,
                })),
              ).map((line) => [line.productId, line.quantity]),
            ),
          }
        : null,
  };
};

/**
 * Sends an order's stock document as its saved rows make it now; a deleted draft moves nothing.
 * A received transfer goes in two versions: what left, then what arrived in the lots core took.
 */
export const sendOrderStock = async (orgId: string, doc: StockDoc) => {
  const { version, moves } = await withOrg(orgId, async (tx) => {
    const [found] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, doc.docId));

    return {
      version: await clockVersion(tx),
      moves: found
        ? await orderMoves(tx, doc.docId)
        : { lines: [], date: new Date(), arrive: null },
    };
  });

  await replaceStock(orgId, { ...doc, version, date: moves.date, lines: moves.lines });

  if (!moves.arrive) return;

  const { to, arrived } = moves.arrive;

  await replaceStock(orgId, {
    ...doc,
    version: version + 1,
    date: moves.date,
    lines: [
      ...moves.lines,
      ...(await arrivalsOf(orgId, doc, to, (productId) => arrived.get(productId) ?? 0)),
    ],
  });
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
