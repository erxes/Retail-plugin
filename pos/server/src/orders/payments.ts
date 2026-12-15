import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { putBack, takeSold } from '#/remainders/remainders.ts';
import { issuesReceipts, queueReceipt, queueReturns, sendWaiting } from '#/ebarimt/issue.ts';
import { cancelWaitingInvoices } from '#/invoices/invoices.ts';
import { db } from '#/db/client.ts';
import { logOrder } from '#/logs/write.ts';
import { orders } from '#/db/schema.ts';
import { announce } from './events.ts';
import { orderDetail, type OrderDetail, paidSum } from './queries.ts';
import type { Till } from './save.ts';
import type { ReceiptBuyer } from '#/ebarimt/issue.ts';
import type { AddPayment, CancelInput, ReturnInput, Settle } from './shapes.ts';
import { statusAfter } from './status.ts';

const unpaid = (order: OrderDetail) => {
  if (order.paidAt) throw new ORPCError('CONFLICT', { message: 'Захиалга төлөгдсөн байна' });

  return order;
};

/** The order after `change`, announced to the POS's devices. */
const changed = async (
  till: Till,
  id: string,
  change: (order: OrderDetail) => Promise<unknown>,
) => {
  const order = await orderDetail(db, till.posId, id);

  await change(order);
  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return orderDetail(db, till.posId, id);
};

/** Adds a payment to an unpaid order; together they may not pay more than its total. */
export const addPayment = (till: Till, input: z.infer<typeof AddPayment>) =>
  changed(till, input.id, async (found) => {
    const order = unpaid(found);

    const adding =
      input.cashAmount +
      input.mobileAmount +
      input.paidAmounts.reduce((sum, paid) => sum + paid.amount, 0);

    if (adding <= 0) throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүнгээ оруулна уу' });

    if (paidSum(order) + adding > order.totalAmount) {
      throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүн захиалгын дүнгээс их байна' });
    }

    await db
      .update(orders)
      .set({
        cashAmount: order.cashAmount + input.cashAmount,
        mobileAmount: order.mobileAmount + input.mobileAmount,
        paidAmounts: [...order.paidAmounts, ...input.paidAmounts],
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));
  });

/** Takes the payments off an unpaid order, to pay it another way. */
export const clearPayments = (till: Till, id: string) =>
  changed(till, id, async (found) => {
    unpaid(found);
    await db
      .update(orders)
      .set({ cashAmount: 0, mobileAmount: 0, paidAmounts: [], updatedAt: new Date() })
      .where(eq(orders.id, id));
  });

const markPaid = async (
  till: Till,
  order: OrderDetail,
  fields: Partial<typeof orders.$inferInsert>,
  buyer: ReceiptBuyer,
) => {
  const now = new Date();

  await db.transaction(async (tx) => {
    await takeSold(tx, till.posId, order.items);

    if (issuesReceipts(till)) await queueReceipt(tx, till, order.id, buyer);

    await tx
      .update(orders)
      .set({
        ...fields,
        paidAt: now,
        updatedAt: now,
        syncState: 'pending',
        syncError: null,
        status: statusAfter({ paid: true, type: order.type }),
      })
      .where(eq(orders.id, order.id));
  });
};

/**
 * Closes a sale its payments cover exactly, then issues the eBarimt receipt the buyer asked for and
 * cancels the order's invoices still waiting. A receipt PosAPI refused or never got keeps the sale
 * paid; the cashier sends it again from history.
 */
export const settle = async (till: Till, input: z.infer<typeof Settle>) => {
  const paid = await settleOrder(till, input);

  await sendWaiting(till, input.id);
  await cancelWaitingInvoices(till, input.id);

  return orderDetail(db, till.posId, paid.id);
};

const settleOrder = (till: Till, input: z.infer<typeof Settle>) =>
  changed(till, input.id, async (found) => {
    const order = unpaid(found);

    if (paidSum(order) !== order.totalAmount) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'Төлсөн дүн захиалгын дүнтэй тэнцэхгүй байна',
      });
    }

    if (input.billType === 'company' && !input.registerNumber) {
      throw new ORPCError('BAD_REQUEST', { message: 'Байгууллагын регистрийн дугаар оруулна уу' });
    }

    const company = input.billType === 'company';

    await markPaid(
      till,
      order,
      {
        billType: input.billType,
        registerNumber: company ? (input.registerNumber ?? null) : null,
        companyName: company ? (input.companyName ?? null) : null,
      },
      {
        billType: input.billType,
        registerNumber: input.registerNumber ?? null,
        companyName: input.companyName ?? null,
        consumerNo: input.consumerNo ?? null,
      },
    );
  });

/** Deletes an unpaid order, given the POS's order password when it has one. */
export const cancel = async (till: Till, { id, password }: z.infer<typeof CancelInput>) => {
  const { orderPassword } = till.config.pos;

  if (orderPassword && password !== orderPassword)
    throw new ORPCError('FORBIDDEN', { message: 'Баталгаажуулах нууц үг буруу байна' });

  const before = unpaid(await orderDetail(db, till.posId, id));

  await cancelWaitingInvoices(till, id);
  await db.transaction(async (tx) => {
    await tx.delete(orders).where(and(eq(orders.posId, till.posId), eq(orders.id, id)));
    await logOrder(tx, {
      posId: till.posId,
      userId: till.userId,
      action: 'cancel',
      before,
      after: null,
    });
  });

  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return { id };
};

/**
 * Returns a paid sale: what goes back to the buyer must be what they paid. An admin's to do, as
 * in the old client: a cashier who could return their own sales could hide what a cash-up counts.
 * Its issued eBarimt receipts are given back at PosAPI once the return is saved.
 */
export const returnOrder = async (till: Till, input: z.infer<typeof ReturnInput>) => {
  const returned = await returnSale(till, input);

  await sendWaiting(till, input.id);

  return orderDetail(db, till.posId, returned.id);
};

const returnSale = (till: Till, input: z.infer<typeof ReturnInput>) =>
  changed(till, input.id, async (order) => {
    if (!till.config.pos.adminIds.includes(till.userId)) {
      throw new ORPCError('FORBIDDEN', { message: 'Захиалгыг зөвхөн админ буцаана' });
    }

    if (!order.paidAt)
      throw new ORPCError('BAD_REQUEST', { message: 'Төлөгдөөгүй захиалгыг цуцална уу' });

    if (order.status === 'return')
      throw new ORPCError('CONFLICT', { message: 'Захиалга буцаагдсан байна' });

    const back = input.cashAmount + input.paidAmounts.reduce((sum, paid) => sum + paid.amount, 0);

    if (back !== paidSum(order)) {
      throw new ORPCError('BAD_REQUEST', { message: 'Буцаах дүн төлсөн дүнтэй тэнцэх ёстой' });
    }

    await db.transaction(async (tx) => {
      await queueReturns(tx, till, order.id);
      await putBack(tx, till.posId, order.items);
      await tx
        .update(orders)
        .set({
          status: 'return',
          returnInfo: {
            cashAmount: input.cashAmount,
            paidAmounts: input.paidAmounts,
            returnedAt: new Date().toISOString(),
            returnedBy: till.userId,
            description: input.description,
          },
          updatedAt: new Date(),
          syncState: 'pending',
          syncError: null,
        })
        .where(eq(orders.id, order.id));

      await logOrder(tx, {
        posId: till.posId,
        userId: till.userId,
        action: 'return',
        before: order,
        after: await orderDetail(tx, till.posId, order.id),
      });
    });
  });
