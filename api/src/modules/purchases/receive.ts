import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { purchaseOrderLines, purchaseOrders, purchaseRejections } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { lockLedger } from '#/modules/stock/post.ts';
import { postReferenced } from '#/modules/stock/referenced.ts';
import { checkSupply, lockedOrder, orderErrors, orderWithLines, referenceOf } from './orders.ts';
import { DeliveryInput, Excess, PurchaseOrderWithLines } from './schemas.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const sendErrors = {
  ...orderErrors,
  EMPTY_ORDER: { status: 400, message: 'Add a product before sending the order' },
};

const send = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Send a draft purchase order to its supplier' })
  .errors(sendErrors)
  .input(z.object({ id: z.string() }))
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'draft') throw errors.NOT_DRAFT();

    const order = await orderWithLines(tx, input.id);

    if (order.lines.length === 0) throw errors.EMPTY_ORDER();

    await checkSupply(tx, order);

    await tx
      .update(purchaseOrders)
      .set({ status: 'ordered', orderedBy: member.userId, orderedAt: new Date() })
      .where(eq(purchaseOrders.id, input.id));

    return orderWithLines(tx, input.id);
  });

const cancelErrors = {
  NOT_ORDERED: { status: 409, message: 'Only a sent order can be cancelled' },
  HAS_DELIVERIES: {
    status: 409,
    message: 'Goods have arrived on this order, so it stays; their receipts are in stock',
  },
};

const cancel = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Cancel a sent purchase order nothing has arrived for' })
  .errors(cancelErrors)
  .input(z.object({ id: z.string() }))
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'ordered') throw errors.NOT_ORDERED();

    if ((await orderWithLines(tx, input.id)).receivedQuantity > 0) throw errors.HAS_DELIVERIES();

    await tx
      .update(purchaseOrders)
      .set({ status: 'cancelled' })
      .where(eq(purchaseOrders.id, input.id));

    return orderWithLines(tx, input.id);
  });

const landedLines = (order: Order, input: DeliveryInput) => {
  const lines = input.lines
    .filter((line) => line.quantity > 0)
    .map((line) => {
      const ordered = order.lines.find((one) => one.productId === line.productId);

      return {
        productId: line.productId,
        quantity: line.quantity,
        lotNumber: line.lotNumber,
        expiresAt: line.expiresAt,
        unitCost: ordered?.unitCost ?? 0,
      };
    });

  const value = lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  return lines.map((line) => {
    const share =
      value > 0
        ? (input.extraCost * line.quantity * line.unitCost) / value
        : (input.extraCost * line.quantity) / count;

    return { ...line, unitCost: line.unitCost + share / line.quantity };
  });
};

const arrivedOf = (input: DeliveryInput) =>
  [...Map.groupBy(input.lines, (line) => line.productId)].map(([productId, lines]) => ({
    productId,
    quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    rejected: lines.reduce((sum, line) => sum + line.rejected, 0),
  }));

const excessOf = (order: Order, input: DeliveryInput) =>
  arrivedOf(input).flatMap((line) => {
    const ordered = order.lines.find((one) => one.productId === line.productId);
    const outstanding = ordered ? ordered.quantity - ordered.receivedQuantity : 0;

    const received = line.quantity + line.rejected;

    return received > outstanding ? [{ productId: line.productId, outstanding, received }] : [];
  });

const recordDelivery = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  input: DeliveryInput,
) => {
  const orderId = input.id;

  const rejections = input.lines.flatMap((line) =>
    line.rejected > 0 && line.rejectReason
      ? [
          {
            orgId: member.orgId,
            orderId,
            productId: line.productId,
            quantity: line.rejected,
            reason: line.rejectReason,
            note: input.note,
            rejectedAt: input.receivedAt ?? new Date(),
            createdBy: member.userId,
          },
        ]
      : [],
  );

  if (rejections.length > 0) await tx.insert(purchaseRejections).values(rejections);

  await Promise.all(
    arrivedOf(input).map((line) =>
      tx
        .update(purchaseOrderLines)
        .set({
          receivedQuantity: sql`${purchaseOrderLines.receivedQuantity} + ${line.quantity}`,
          rejectedQuantity: sql`${purchaseOrderLines.rejectedQuantity} + ${line.rejected}`,
        })
        .where(
          sql`${purchaseOrderLines.orderId} = ${orderId} and ${purchaseOrderLines.productId} = ${line.productId}`,
        ),
    ),
  );

  const after = await orderWithLines(tx, orderId);

  if (after.lines.every((line) => line.receivedQuantity >= line.quantity))
    await tx
      .update(purchaseOrders)
      .set({ status: 'received', receivedAt: new Date() })
      .where(eq(purchaseOrders.id, orderId));
};

const receiveErrors = {
  NOT_ORDERED: { status: 409, message: 'Goods arrive only on a sent order' },
  NOT_ON_ORDER: {
    status: 400,
    message: 'A product in the delivery is not on the order',
    data: z.object({ productIds: z.array(z.string()) }),
  },
  COST_WITHOUT_GOODS: {
    status: 400,
    message: 'Extra cost needs goods taken into stock to share it',
  },
  TOO_MANY: {
    status: 409,
    message: 'More arrived than the order still waits for',
    data: z.object({ excess: z.array(Excess) }),
  },
};

const receive = writes(PERMISSIONS.purchaseReceive)
  .route({ summary: 'Receive goods on a sent purchase order into stock' })
  .errors(receiveErrors)
  .input(DeliveryInput)
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await lockLedger(tx, member.orgId);

    const { status, number } = await lockedOrder(tx, input.id);

    if (status !== 'ordered') throw errors.NOT_ORDERED();

    const order = await orderWithLines(tx, input.id);

    const productIds = input.lines
      .map((line) => line.productId)
      .filter((productId) => !order.lines.some((line) => line.productId === productId));

    if (productIds.length > 0) throw errors.NOT_ON_ORDER({ data: { productIds } });

    const excess = excessOf(order, input);

    if (excess.length > 0) throw errors.TOO_MANY({ data: { excess } });

    const lines = landedLines(order, input);

    if (lines.length === 0 && input.extraCost > 0) throw errors.COST_WITHOUT_GOODS();

    if (lines.length > 0) {
      await postReferenced(tx, member.orgId, {
        ...referenceOf(input.id),
        kind: 'receipt',
        branchId: order.branchId,
        documentDate: input.receivedAt ?? new Date(),
        note: input.note ? `Purchase order ${number}: ${input.note}` : `Purchase order ${number}`,
        userId: member.userId,
        lines,
      });
    }

    await recordDelivery(tx, member, input);

    return orderWithLines(tx, input.id);
  });

const closeErrors = {
  NOT_ORDERED: { status: 409, message: 'Only a sent order can be closed' },
  NOTHING_ARRIVED: {
    status: 409,
    message: 'Nothing has arrived on this order; cancel it instead',
  },
};

const close = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Close a sent purchase order short: what has not arrived will not come' })
  .errors(closeErrors)
  .input(z.object({ id: z.string() }))
  .output(PurchaseOrderWithLines)
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'ordered') throw errors.NOT_ORDERED();

    if ((await orderWithLines(tx, input.id)).receivedQuantity === 0) throw errors.NOTHING_ARRIVED();

    await tx
      .update(purchaseOrders)
      .set({ status: 'received', receivedAt: new Date() })
      .where(eq(purchaseOrders.id, input.id));

    return orderWithLines(tx, input.id);
  });

export const receiveProcedures = { send, cancel, receive, close };
