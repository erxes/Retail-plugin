import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { RETURN_REASONS, returns } from '#/db/schema.ts';
import { takeRepayment } from '#/modules/credit/ledger.ts';
import { receiptForPaid } from '#/modules/ebarimt/orders.ts';
import { createReturn } from '#/modules/returns/returns.ts';
import { receiveReturn } from '#/modules/returns/steps.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedOrder, orderErrors, orderWithLines } from './orders.ts';
import { OrderWithLines } from './schemas.ts';
import { moveTo, type Step } from './steps.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

/**
 * A ready order leaves at what was picked. A sale is billed now: `paidAt`, its eBarimt receipt,
 * the charge of its total to the shop's credit (credit or cash on delivery) and earned points;
 * a buyer without a charge pays its total in cash.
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
};

const ship = writes(PERMISSIONS.orderAccept)
  .route({ summary: 'Hand a ready order over at the counter: picked up, it ships' })
  .errors(shipErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'accepted') throw errors.WRONG_STATUS();

    const order = await orderWithLines(tx, input.id);

    if (!order.readyAt) throw errors.NOT_READY();

    return shipOrder(tx, { member, afterCommit }, order);
  });

const Refused = z.object({
  lineId: z.string(),
  quantity: z.number().positive().multipleOf(0.001),
  reason: z.enum(RETURN_REASONS),
});

const DeliveryInput = z.object({
  id: z.string(),
  collected: z.number().int().min(0).optional(),
  refused: z
    .array(Refused)
    .max(500)
    .default([])
    .refine((lines) => new Set(lines.map((line) => line.lineId)).size === lines.length, {
      message: 'A line is refused once',
    }),
});

/** Refused lines come back as a received return that restocks them and refunds their share. */
const refuse = async (tx: Tx, step: Step, order: Order, refused: z.infer<typeof Refused>[]) => {
  if (refused.length === 0) return 0;

  const made = await createReturn(tx, step.member, {
    orderId: order.id,
    refundMethod: order.creditAmount > 0 ? 'credit' : 'cash',
    note: 'Refused on delivery',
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

  return (await receiveReturn(tx, step, made.id, order.id)).amount;
};

const deliver = writes(PERMISSIONS.orderAccept, PERMISSIONS.tripDrive)
  .route({
    summary:
      'Deliver a shipped order: cash collected pays the shop’s debt back, refused lines come back to stock. A transfer’s goods come in at its destination',
  })
  .errors(orderErrors)
  .input(DeliveryInput)
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'shipped') throw errors.WRONG_STATUS();

    const order = await orderWithLines(tx, input.id);

    if (order.kind === 'transfer' && (input.collected !== undefined || input.refused.length > 0))
      throw invalid('A transfer arrives whole and is not paid');

    const now = new Date();

    await moveTo(tx, member.orgId, { id: order.id, from: 'shipped' }, 'delivered', {
      deliveredAt: now,
    });

    const refunded = await refuse(tx, { member, afterCommit }, order, input.refused);

    if (order.creditAmount > 0 && order.companyId && input.collected)
      await takeRepayment(tx, member.orgId, {
        companyId: order.companyId,
        amount: input.collected,
        method: 'cash',
        occurredAt: now,
        note: order.number,
        userId: member.userId,
      });

    if (
      order.creditAmount === 0 &&
      input.collected !== undefined &&
      input.collected !== order.total - refunded
    )
      throw invalid(`Without credit the buyer pays what they keep: ${order.total - refunded}`);

    return orderWithLines(tx, order.id);
  });

export const deliveryProcedures = { ship, deliver };
