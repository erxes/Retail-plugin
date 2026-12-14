import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { orders, returns } from '#/db/schema.ts';
import { type AfterCommit, receiptForPaid, receiptsBack } from '#/modules/ebarimt/orders.ts';
import { voucherPayment } from '#/modules/loyalty/vouchers.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { createDraft, lockedOrder, orderErrors, orderWithLines } from './orders.ts';
import { OrderInput, OrderWithLines, PaymentInput } from './schemas.ts';
import { syncOrder } from './sync.ts';

type Status = (typeof orders.$inferSelect)['status'];

const moveTo = async (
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

const payOrder = async (
  tx: Tx,
  {
    member,
    afterCommit,
  }: { member: Pick<PluginMember, 'orgId' | 'userId'>; afterCommit: AfterCommit },
  id: string,
  { voucherCode, ...payment }: PaymentInput,
) => {
  const { status } = await lockedOrder(tx, id);

  if (status !== 'draft' && status !== 'confirmed')
    throw new ORPCError('WRONG_STATUS', { status: 409, message: orderErrors.WRONG_STATUS.message });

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

  const paidOrder = await moveTo(tx, member.orgId, { id, from: status }, 'paid', {
    ...payment,
    cashAmount,
    ...voucher,
    paidAt: now,
    confirmedAt: order.confirmedAt ?? now,
  });

  await receiptForPaid(tx, afterCommit, {
    orgId: member.orgId,
    userId: member.userId,
    order: paidOrder,
    key: `${id}:paid`,
  });

  return paidOrder;
};

const confirm = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Confirm a draft rep order: its goods leave stock, to be paid later' })
  .errors({
    ...orderErrors,
    NOT_REP: { status: 409, message: 'Only a rep order is confirmed; a POS order is paid' },
  })
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { status, kind } = await lockedOrder(tx, input.id);

    if (status !== 'draft') throw errors.NOT_DRAFT();

    if (kind !== 'rep') throw errors.NOT_REP();

    return moveTo(tx, member.orgId, { id: input.id, from: 'draft' }, 'confirmed', {
      confirmedAt: new Date(),
    });
  });

const pay = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Take the payment for a draft or confirmed order' })
  .errors(orderErrors)
  .input(PaymentInput.extend({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input: { id, ...payment }, context: { tx, member, afterCommit } }) =>
    payOrder(tx, { member, afterCommit }, id, payment),
  );

const checkout = writes(PERMISSIONS.orderSell)
  .route({ summary: 'Ring up a sale and take its payment in one step' })
  .input(OrderInput.extend({ payment: PaymentInput }))
  .output(OrderWithLines)
  .handler(async ({ input: { payment, ...input }, context: { tx, member, afterCommit } }) => {
    const draft = await createDraft(tx, member, input);

    return payOrder(tx, { member, afterCommit }, draft.id, payment);
  });

const returnErrors = {
  ...orderErrors,
  HAS_RETURNS: {
    status: 409,
    message: 'Goods of this order are on a return; take the rest back with a return too',
  },
};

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
      'Take a paid order back: its goods return to stock, its points go, its eBarimt receipts are returned',
  })
  .errors(returnErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member, afterCommit }, errors }) => {
    if ((await lockedOrder(tx, input.id)).status !== 'paid') throw errors.WRONG_STATUS();

    if (await hasReturns(tx, input.id)) throw errors.HAS_RETURNS();

    const order = await moveTo(tx, member.orgId, { id: input.id, from: 'paid' }, 'returned', {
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

const cancel = writes(PERMISSIONS.orderReturn)
  .route({ summary: 'Cancel an unpaid order: what it held or took comes back' })
  .errors(orderErrors)
  .input(z.object({ id: z.string() }))
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const { status } = await lockedOrder(tx, input.id);

    if (status !== 'draft' && status !== 'confirmed') throw errors.WRONG_STATUS();

    return moveTo(tx, member.orgId, { id: input.id, from: status }, 'cancelled', {
      closedAt: new Date(),
    });
  });

export const stepProcedures = { confirm, pay, checkout, return: returnOrder, cancel };
