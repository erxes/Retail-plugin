import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { orders, pickLists, returns, tripStops } from '#/db/schema.ts';
import { type AfterCommit, receiptForPaid, receiptsBack } from '#/modules/ebarimt/orders.ts';
import { voucherPayment } from '#/modules/loyalty/vouchers.ts';
import { checkReach } from '#/modules/places/access.ts';
import { leavePlannedTrip } from '#/modules/trips/stops.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkReachOf, createDraft, orderErrors } from './orders.ts';
import { lockedOrder, orderWithLines } from './rows.ts';
import { OrderFields, OrderWithLines, PaymentInput } from './schemas.ts';
import { syncOrder } from './sync.ts';

type Status = (typeof orders.$inferSelect)['status'];

export interface Step {
  member: Pick<PluginMember, 'orgId' | 'userId'>;
  afterCommit: AfterCommit;
}

/** Moves an order to a status with its stamps, then brings its stock, points and credit along. */
export const moveTo = async (
  tx: Tx,
  orgId: string,
  { id, from }: { id: string; from: Status },
  status: Status,
  stamps: Partial<typeof orders.$inferInsert> = {},
) => {
  await tx
    .update(orders)
    .set({ ...stamps, status })
    .where(eq(orders.id, id));

  const order = await orderWithLines(tx, id);

  await syncOrder(tx, orgId, order, from);

  return order;
};

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

const payAtTill = async (
  tx: Tx,
  { member, afterCommit }: Step,
  id: string,
  { voucherCode, ...payment }: PaymentInput,
) => {
  const order = await orderWithLines(tx, id);

  const voucher = voucherCode
    ? await voucherPayment(tx, {
        code: voucherCode,
        due: order.total,
        orderId: id,
        customerId: order.customerId,
      })
    : { voucherId: null, voucherAmount: 0 };

  const others = payment.cardAmount + payment.mobileAmount + payment.creditAmount;
  const over = payment.cashAmount + others + voucher.voucherAmount - order.total;

  const cashAmount =
    voucher.voucherAmount > 0 && over > 0 && over <= payment.cashAmount
      ? payment.cashAmount - over
      : payment.cashAmount;

  const paid = cashAmount + others + voucher.voucherAmount;

  if (paid !== order.total)
    throw invalid(`The payments come to ${paid}, the order to ${order.total}`);

  const now = new Date();

  const sold = await moveTo(tx, member.orgId, { id, from: 'draft' }, 'delivered', {
    ...payment,
    cashAmount,
    ...voucher,
    paidAt: now,
    shippedAt: now,
    deliveredAt: now,
  });

  await receiptForPaid(tx, afterCommit, {
    orgId: member.orgId,
    userId: member.userId,
    order: sold,
    key: `${id}:paid`,
  });

  return sold;
};

const checkout = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Ring up a till sale and take its payment: it is delivered in one step' })
  .input(OrderFields.extend({ kind: z.literal('pos').default('pos'), payment: PaymentInput }))
  .output(OrderWithLines)
  .handler(async ({ input: { payment, ...input }, context: { tx, member, afterCommit } }) => {
    const draft = await createDraft(tx, member, { ...input, payment: null });

    return payAtTill(tx, { member, afterCommit }, draft.id, payment);
  });

const returnErrors = {
  ...orderErrors,
  HAS_RETURNS: {
    status: 409,
    message: 'Goods of this order are on a return; take the rest back with a return too',
  },
  NOT_BACK: {
    status: 409,
    message: 'The order’s goods are still with a driver: a keeper takes them back first',
  },
};

/** A stop that could not deliver whose goods no keeper has taken back yet. */
const stillOut = async (tx: Tx, orderId: string) =>
  (
    await tx
      .select({ id: tripStops.id })
      .from(tripStops)
      .where(
        and(
          eq(tripStops.orderId, orderId),
          isNotNull(tripStops.failedAt),
          isNull(tripStops.backAt),
        ),
      )
      .limit(1)
  ).length > 0;

const hasReturns = async (tx: Tx, orderId: string) =>
  (
    await tx
      .select({ id: returns.id })
      .from(returns)
      .where(and(eq(returns.orderId, orderId), ne(returns.status, 'rejected')))
      .limit(1)
  ).length > 0;

const returnOrder = writes(PERMISSIONS.orderReturn)
  .route({
    summary:
      'Take a shipped or delivered sale back whole: its goods return to stock, its points and charge go, its eBarimt receipts are returned',
  })
  .errors(returnErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    const { status, kind, branchId } = await lockedOrder(tx, input.id);

    await checkReach(member, branchId);

    if ((status !== 'shipped' && status !== 'delivered') || kind === 'transfer')
      throw errors.WRONG_STATUS();

    if (await hasReturns(tx, input.id)) throw errors.HAS_RETURNS();

    if (status === 'shipped' && (await stillOut(tx, input.id))) throw errors.NOT_BACK();

    const order = await moveTo(tx, member.orgId, { id: input.id, from: status }, 'returned', {
      closedAt: new Date(),
    });

    await receiptsBack(tx, afterCommit, {
      orgId: member.orgId,
      userId: member.userId,
      order,
      key: `${input.id}:returned`,
    });

    return order;
  });

const cancel = writes(PERMISSIONS.orderSell, PERMISSIONS.orderAccept, PERMISSIONS.orderReturn)
  .route({
    summary:
      'Cancel a draft or accepted order: what it held is free again, its pick lists go and it leaves its planned trip. Its creator cancels a draft; a manager any',
  })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { status, createdBy, branchId, toBranchId } = await lockedOrder(tx, input.id);

    await checkReachOf(member, { branchId, toBranchId });

    if (status !== 'draft' && status !== 'accepted') throw errors.WRONG_STATUS();

    const manages = member.can(PERMISSIONS.orderAccept) || member.can(PERMISSIONS.orderReturn);

    if (!manages && (status !== 'draft' || createdBy !== member.userId))
      throw new ORPCError('FORBIDDEN', {
        message: 'A manager cancels an accepted order, or a draft someone else made',
      });

    await tx.delete(pickLists).where(eq(pickLists.orderId, input.id));
    await leavePlannedTrip(tx, input.id);

    return moveTo(tx, member.orgId, { id: input.id, from: status }, 'cancelled', {
      closedAt: new Date(),
    });
  });

export const stepProcedures = { checkout, return: returnOrder, cancel };
