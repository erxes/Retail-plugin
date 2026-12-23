import type { PluginMember } from '@erxes/plugin-sdk';
import { and, eq, sql } from 'drizzle-orm';
import type { AfterCommit } from '#/modules/ebarimt/orders.ts';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import { returnLines, returns } from '#/db/schema.ts';
import { refundCredit } from '#/modules/credit/ledger.ts';
import { checkReach } from '#/modules/places/access.ts';
import { receiptForKept } from '#/modules/ebarimt/orders.ts';
import { takeBackPoints } from '#/modules/loyalty/points.ts';
import { lockedOrder, orderWithLines } from '#/modules/selling/rows.ts';
import { sendOrderLater } from '#/modules/selling/sync.ts';
import { settleTripsOf } from '#/modules/trips/settle.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedReturn, returnErrors, returnWithLines } from './returns.ts';
import { ReturnWithLines } from './schemas.ts';

const stepErrors = {
  ...returnErrors,
  NOT_APPROVED: { status: 409, message: 'Only an approved return is received' },
  DECIDED: { status: 409, message: 'The return has been decided already' },
  NOT_RECEIVED: {
    status: 409,
    message: 'Only a received return is counted in, once',
  },
  COUNT_OFF: {
    status: 400,
    message: 'What goes back on sale, damaged and missing come to what the line returns',
  },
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

/** Goods the return brings back are on their way: the order's document says they are coming. */
const restock = async (tx: Tx, member: Member, order: Order, received: Received) => {
  if (received.lines.some((line) => line.restock)) await sendOrderLater(tx, member.orgId, order);
};

/**
 * An approved return is settled: money back to the buyer, points taken back and a new eBarimt
 * receipt for what they keep. Its goods are on their way back until a keeper counts them in.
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
      'Receive an approved return: money back to the buyer and a new eBarimt receipt for what they keep. Its goods come back on sale once a keeper counts them in',
  })
  .errors(stepErrors)
  .input(z.object({ id: z.string() }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    const { status, orderId } = await lockedReturn(tx, input.id);

    if (status !== 'approved') throw errors.NOT_APPROVED();

    const order = await lockedOrder(tx, orderId);

    await checkReach(member, order.branchId);

    if (order.status !== 'delivered') throw errors.NOT_DELIVERED();

    return receiveReturn(tx, { member, afterCommit }, input.id, orderId);
  });

const Counted = z.object({
  lineId: z.string(),
  restocked: z.number().min(0).multipleOf(0.001),
  damaged: z.number().min(0).multipleOf(0.001).default(0),
  missing: z.number().min(0).multipleOf(0.001).default(0),
});

const checkIn = writes(
  PERMISSIONS.pickWork,
  PERMISSIONS.orderAccept,
  PERMISSIONS.stockManage,
  PERMISSIONS.orderReturn,
)
  .route({
    summary:
      'Count a received return’s goods in at the warehouse: what is fit goes back on sale, damaged or missing stays out. A line left out comes back whole when it restocks, else as damaged',
  })
  .errors(stepErrors)
  .input(z.object({ id: z.string(), lines: z.array(Counted).max(500).default([]) }))
  .output(ReturnWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const [found] = await tx
      .select({ status: returns.status, orderId: returns.orderId, checkedAt: returns.checkedAt })
      .from(returns)
      .where(eq(returns.id, input.id))
      .for('update');

    if (!found) throw errors.NOT_RECEIVED();

    const order = await lockedOrder(tx, found.orderId);

    await checkReach(member, order.branchId);

    if (found.status !== 'received' || found.checkedAt) throw errors.NOT_RECEIVED();

    const counted = new Map(input.lines.map((line) => [line.lineId, line]));
    const back = await returnWithLines(tx, input.id);

    await inTurn(back.lines, async (line) => {
      const given = counted.get(line.id);

      const count = given ?? {
        restocked: line.restock ? line.quantity : 0,
        damaged: line.restock ? 0 : line.quantity,
        missing: 0,
      };

      if (
        Math.round((count.restocked + count.damaged + count.missing) * 1000) !==
        Math.round(line.quantity * 1000)
      )
        throw errors.COUNT_OFF();

      await tx
        .update(returnLines)
        .set({ restocked: count.restocked, damaged: count.damaged, missing: count.missing })
        .where(eq(returnLines.id, line.id));
    });

    await tx
      .update(returns)
      .set({ checkedBy: member.userId, checkedAt: new Date() })
      .where(eq(returns.id, input.id));

    await settleTripsOf(tx, found.orderId);
    await sendOrderLater(tx, member.orgId, { kind: order.kind, id: found.orderId });

    return returnWithLines(tx, input.id);
  });

export const returnStepProcedures = { approve, reject, receive, checkIn };
