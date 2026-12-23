import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { RETURN_REASONS, returns, tripStops } from '#/db/schema.ts';
import { receiptForKept, receiptForPaid } from '#/modules/ebarimt/orders.ts';
import { PaymentLine, takePayments } from '#/modules/payments/take.ts';
import { checkReach } from '#/modules/places/access.ts';
import { createReturn } from '#/modules/returns/returns.ts';
import { receiveReturn } from '#/modules/returns/steps.ts';
import { drivesOrder, openStopOf } from '#/modules/trips/stops.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { orderErrors } from './orders.ts';
import { lockedOrder, orderWithLines } from './rows.ts';
import { OrderWithLines } from './schemas.ts';
import { moveTo, type Step } from './steps.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

/**
 * A ready order leaves at what was picked. A sale is billed now: `paidAt`, its eBarimt receipt,
 * the charge of its total to the shop's credit (credit or cash on delivery) and earned points;
 * a buyer without a charge pays its total on delivery.
 */
export const shipOrder = async (tx: Tx, { member, afterCommit }: Step, order: Order) => {
  const now = new Date();
  const sale = order.kind !== 'transfer';
  const charged = sale && order.companyId !== null && order.payment !== null;

  const shipped = await moveTo(tx, member.orgId, { id: order.id, from: order.status }, 'shipped', {
    shippedAt: now,
    paidAt: sale ? now : null,
    creditAmount: charged ? order.total : 0,
    cashAmount: sale && !charged ? order.total : 0,
  });

  if (sale)
    await receiptForPaid(tx, afterCommit, {
      orgId: member.orgId,
      userId: member.userId,
      order: shipped,
      key: `${order.id}:paid`,
    });

  return shipped;
};

const shipErrors = {
  ...orderErrors,
  NOT_READY: { status: 409, message: 'The order ships once every pick list is done' },
  ON_TRIP: { status: 409, message: 'The order is on a trip: loading the trip ships it' },
};

const ship = writes(PERMISSIONS.orderAccept)
  .route({ summary: 'Hand a ready order not on a trip over at the counter: picked up, it ships' })
  .errors(shipErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    const locked = await lockedOrder(tx, input.id);

    await checkReach(member, locked.branchId);

    if (locked.status !== 'accepted') throw errors.WRONG_STATUS();

    const order = await orderWithLines(tx, input.id);

    if (!order.readyAt) throw errors.NOT_READY();

    if (await openStopOf(tx, input.id)) throw errors.ON_TRIP();

    return shipOrder(tx, { member, afterCommit }, order);
  });

const Refused = z.object({
  lineId: z.string(),
  quantity: z.number().positive().multipleOf(0.001),
  reason: z.enum(RETURN_REASONS),
});

export const Delivery = z.object({
  /** How the shop paid, split as at a till; a transfer between places is not paid. */
  payments: z.array(PaymentLine).max(20).default([]),
  refused: z
    .array(Refused)
    .max(500)
    .default([])
    .refine((lines) => new Set(lines.map((line) => line.lineId)).size === lines.length, {
      message: 'A line is refused once',
    }),
});

type Delivery = z.infer<typeof Delivery>;

/**
 * Refused lines come back as a return the order's money settles at once: the shop pays for what
 * it keeps. The goods stay with the driver, on their way back, until a keeper counts them in.
 */
const refuse = async (tx: Tx, step: Step, order: Order, refused: z.infer<typeof Refused>[]) => {
  if (refused.length === 0) return;

  const made = await createReturn(tx, step.member, {
    orderId: order.id,
    refundMethod: order.creditAmount > 0 ? 'credit' : 'cash',
    note: '',
    lines: refused.map((line) => ({
      orderLineId: line.lineId,
      quantity: line.quantity,
      reason: line.reason,
      restock: true,
    })),
  });

  await tx
    .update(returns)
    .set({ status: 'approved', decidedBy: step.member.userId, decidedAt: new Date() })
    .where(eq(returns.id, made.id));

  await receiveReturn(tx, step, made.id, order.id);
};

interface Deliverer extends Step {
  member: Pick<PluginMember, 'orgId' | 'userId' | 'can'>;
}

/**
 * The driver of the order's trip delivers it; who accepts orders or plans trips delivers any
 * order of the places they work at.
 */
const mayDeliver = async (tx: Tx, member: Deliverer['member'], order: Order) => {
  if (await drivesOrder(tx, order.id, member.userId)) return;

  if (!member.can(PERMISSIONS.orderAccept) && !member.can(PERMISSIONS.tripManage))
    throw new ORPCError('FORBIDDEN', {
      message: 'Only the driver of its trip delivers this order',
    });

  await checkReach(member, order.branchId);
};

/** The open stop an order is delivered at, if it is on a trip. */
const stopOf = async (tx: Tx, orderId: string) => {
  const [stop] = await tx
    .select({ id: tripStops.id, tripId: tripStops.tripId })
    .from(tripStops)
    .where(and(eq(tripStops.orderId, orderId), isNull(tripStops.failedAt)));

  return stop ?? null;
};

/**
 * Delivers a shipped sale: refused lines settle at once and their goods ride back, the payments
 * are taken as at a till, and the order's trip stop says when and what cash its driver took.
 */
export const deliverOrder = async (tx: Tx, step: Deliverer, id: string, input: Delivery) => {
  if ((await lockedOrder(tx, id)).status !== 'shipped')
    throw new ORPCError('WRONG_STATUS', orderErrors.WRONG_STATUS);

  const order = await orderWithLines(tx, id);

  await mayDeliver(tx, step.member, order);

  if (order.kind === 'transfer')
    throw invalid('A transfer is received at its destination, and is not paid');

  const now = new Date();
  const stop = await stopOf(tx, id);

  await moveTo(tx, step.member.orgId, { id, from: 'shipped' }, 'delivered', {
    deliveredAt: now,
    deliveredBy: step.member.userId,
  });

  await refuse(tx, step, order, input.refused);

  const paid = await takePayments(tx, step.member, order, input.payments, {
    tripId: stop?.tripId ?? null,
    at: now,
  });

  if (paid.points > 0 || paid.transfers > 0)
    await receiptForKept(tx, step.afterCommit, {
      orgId: step.member.orgId,
      userId: step.member.userId,
      order: await orderWithLines(tx, id),
      key: `${id}:delivered`,
    });

  const cash = input.payments
    .filter((line) => line.method === 'cash')
    .reduce((sum, line) => sum + line.amount, 0);

  if (stop)
    await tx
      .update(tripStops)
      .set({ deliveredAt: now, collected: cash })
      .where(eq(tripStops.id, stop.id));

  return orderWithLines(tx, id);
};

const deliver = writes(PERMISSIONS.orderAccept, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Deliver a shipped sale: refused lines come back to be counted in, the shop pays as at a till (cash, transfer, points, credit). A driver delivers the orders on their trips',
  })
  .errors(orderErrors)
  .input(Delivery.extend({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input: { id, ...delivery }, context: { tx, member, afterCommit } }) =>
    deliverOrder(tx, { member, afterCommit }, id, delivery),
  );

export const deliveryProcedures = { ship, deliver };
