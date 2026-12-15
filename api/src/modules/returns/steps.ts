import type { PluginMember } from '@erxes/plugin-sdk';
import { and, eq, sql } from 'drizzle-orm';
import type { AfterCommit } from '#/modules/ebarimt/orders.ts';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { returnLines, returns } from '#/db/schema.ts';
import { refundCredit } from '#/modules/credit/ledger.ts';
import { receiptForKept } from '#/modules/ebarimt/orders.ts';
import { takeBackPoints } from '#/modules/loyalty/points.ts';
import { lockedOrder, orderWithLines } from '#/modules/selling/orders.ts';
import { referenceOf } from '#/modules/selling/sync.ts';
import { lockLedger } from '#/modules/stock/post.ts';
import { linesBack, postReferenced } from '#/modules/stock/referenced.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedReturn, returnErrors, returnWithLines } from './returns.ts';
import { ReturnWithLines } from './schemas.ts';

const stepErrors = {
  ...returnErrors,
  NOT_APPROVED: { status: 409, message: 'Only an approved return is received' },
  DECIDED: { status: 409, message: 'The return has been decided already' },
};

const approve = writes(PERMISSIONS.orderReturn)
  .route({ summary: 'Approve a requested return: the goods may come back' })
  .errors(stepErrors)
  .input(z.object({ id: z.string() }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if ((await lockedReturn(tx, input.id)).status !== 'requested') throw errors.DECIDED();

    await tx
      .update(returns)
      .set({ status: 'approved', decidedBy: member.userId, decidedAt: new Date() })
      .where(eq(returns.id, input.id));

    return returnWithLines(tx, input.id);
  });

const reject = writes(PERMISSIONS.orderReturn)
  .route({ summary: 'Reject a return that has not been received, saying why' })
  .errors(stepErrors)
  .input(z.object({ id: z.string(), rejectNote: z.string().trim().max(2000).default('') }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { status } = await lockedReturn(tx, input.id);

    if (status !== 'requested' && status !== 'approved') throw errors.DECIDED();

    await tx
      .update(returns)
      .set({
        status: 'rejected',
        rejectNote: input.rejectNote,
        decidedBy: member.userId,
        decidedAt: new Date(),
      })
      .where(eq(returns.id, input.id));

    return returnWithLines(tx, input.id);
  });

type Received = Awaited<ReturnType<typeof returnWithLines>>;

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const returnedValue = async (tx: Tx, order: Order) => {
  const rows = await tx
    .select({
      orderLineId: returnLines.orderLineId,
      quantity: sql`sum(${returnLines.quantity})`.mapWith(Number),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(and(eq(returns.orderId, order.id), eq(returns.status, 'received')))
    .groupBy(returnLines.orderLineId);

  const back = new Map(rows.map((row) => [row.orderLineId, row.quantity]));

  return order.lines.reduce((sum, line) => {
    const quantity = back.get(line.id) ?? 0;

    return (
      sum +
      (quantity >= line.quantity
        ? line.amount
        : Math.round((line.amount * quantity) / line.quantity))
    );
  }, 0);
};

type Member = Pick<PluginMember, 'orgId' | 'userId'>;

const restock = async (tx: Tx, member: Member, order: Order, received: Received) => {
  const goods = [
    ...Map.groupBy(
      received.lines.filter((line) => line.restock),
      (line) => line.productId,
    ),
  ].map(([productId, lines]) => ({
    productId,
    quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
  }));

  if (goods.length === 0) return;

  await postReferenced(tx, member.orgId, {
    ...referenceOf(order),
    kind: 'receipt',
    branchId: order.branchId,
    documentDate: new Date(),
    note: `Return ${received.number}`,
    userId: member.userId,
    lines: await linesBack(tx, referenceOf(order), goods),
  });
};

/**
 * An approved return arrives: goods back into stock at their gates, money back to the buyer,
 * points taken back and a new eBarimt receipt for what they keep.
 */
export const receiveReturn = async (
  tx: Tx,
  { member, afterCommit }: { member: Member; afterCommit: AfterCommit },
  id: string,
  orderId: string,
) => {
  const now = new Date();

  await tx
    .update(returns)
    .set({ status: 'received', receivedBy: member.userId, receivedAt: now })
    .where(eq(returns.id, id));

  const received = await returnWithLines(tx, id);
  const order = await orderWithLines(tx, orderId);
  const refund = { returnId: received.id, number: received.number, userId: member.userId };

  await restock(tx, member, order, received);

  if (received.refundMethod === 'credit' && order.companyId)
    await refundCredit(tx, member.orgId, {
      ...refund,
      companyId: order.companyId,
      amount: received.amount,
      at: now,
    });

  if (order.customerId) {
    const pointsTaken = await takeBackPoints(tx, member.orgId, {
      ...refund,
      orderId,
      customerId: order.customerId,
      subtotal: order.subtotal,
      pointsSpent: order.pointsSpent,
      returned: await returnedValue(tx, order),
    });

    await tx.update(returns).set({ pointsTaken }).where(eq(returns.id, id));
  }

  await receiptForKept(tx, afterCommit, {
    orgId: member.orgId,
    userId: member.userId,
    order,
    key: `${orderId}:return:${id}`,
  });

  return returnWithLines(tx, id);
};

const receive = writes(PERMISSIONS.orderReturn)
  .route({
    summary:
      'Receive an approved return: goods back into stock, money back to the buyer, a new eBarimt receipt for what they keep',
  })
  .errors(stepErrors)
  .input(z.object({ id: z.string() }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    await lockLedger(tx, member.orgId);

    const { status, orderId } = await lockedReturn(tx, input.id);

    if (status !== 'approved') throw errors.NOT_APPROVED();

    if ((await lockedOrder(tx, orderId)).status !== 'delivered') throw errors.NOT_DELIVERED();

    return receiveReturn(tx, { member, afterCommit }, input.id, orderId);
  });

export const returnStepProcedures = { approve, reject, receive };
