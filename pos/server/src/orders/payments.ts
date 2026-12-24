import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { isAdmin } from '#/auth/roles.ts';
import { db, type Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';
import { issuesReceipts, queueReceipt, queueReturns, type ReceiptBuyer } from '#/ebarimt/queue.ts';
import { sendWaiting } from '#/ebarimt/send.ts';
import { cancelWaitingInvoices } from '#/invoices/invoices.ts';
import {
  checkNoneOnline,
  checkPaidOnce,
  checkTyped,
  onlineOf,
  placePaid,
} from '#/invoices/online.ts';
import { logOrder } from '#/logs/write.ts';
import { putBack, takeSold } from '#/remainders/remainders.ts';
import { announce } from './events.ts';
import { orderDetail, type OrderDetail, paidSum } from './queries.ts';
import type { Till } from './save.ts';
import type { AddPayment, CancelInput, ReturnInput, Settle } from './shapes.ts';
import { statusAfter } from './status.ts';

// Each change reads, checks and writes the order in one transaction, so nothing lands between: not
// another press, another device, nor a payment made online.

const unpaid = (order: OrderDetail) => {
  if (order.paidAt) throw new ORPCError('CONFLICT', { message: 'Захиалга төлөгдсөн байна' });

  return order;
};

/** The order after `change`, announced to the POS's devices. */
const changed = async (
  till: Till,
  id: string,
  change: (tx: Tx, order: OrderDetail) => Promise<unknown>,
) => {
  await db.transaction(async (tx) => change(tx, await orderDetail(tx, till.posId, id)));
  announce({ posId: till.posId, orderId: id, kind: 'order' });

  return orderDetail(db, till.posId, id);
};

/** Adds a payment to an unpaid order; together they may not pay more than its total. */
export const addPayment = (till: Till, input: z.infer<typeof AddPayment>) =>
  changed(till, input.id, async (tx, found) => {
    const order = unpaid(found);

    const adding =
      input.cashAmount +
      input.mobileAmount +
      input.paidAmounts.reduce((sum, paid) => sum + paid.amount, 0);

    if (adding <= 0) throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүнгээ оруулна уу' });

    if (input.paidBefore !== undefined && input.paidBefore !== paidSum(order)) {
      throw new ORPCError('CONFLICT', {
        message:
          'Төлбөр аль хэдийн бүртгэгдсэн байна: төлсөн дүнг шалгаад, үлдэгдэл байвал түүнийг авна уу',
      });
    }

    if (paidSum(order) + adding > order.totalAmount) {
      throw new ORPCError('BAD_REQUEST', { message: 'Төлөх дүн захиалгын дүнгээс их байна' });
    }

    await tx
      .update(orders)
      .set({
        cashAmount: order.cashAmount + input.cashAmount,
        mobileAmount: order.mobileAmount + input.mobileAmount,
        paidAmounts: [...order.paidAmounts, ...input.paidAmounts],
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));
  });

/**
 * Takes the payments the cashier typed off an unpaid order, to pay it another way. What was paid
 * online stays, and what found no room beside them goes on now.
 */
export const clearPayments = (till: Till, id: string) =>
  changed(till, id, async (tx, found) => {
    const order = unpaid(found);
    const left = { cashAmount: 0, mobileAmount: 0, paidAmounts: onlineOf(order) };

    checkTyped(order);
    await tx
      .update(orders)
      .set({ ...left, updatedAt: new Date() })
      .where(eq(orders.id, id));
    await placePaid(tx, till.config, { ...order, ...left });
  });

/** Refuses a sale its payments don't cover exactly, or a company's with no register to name. */
const checkSettled = (found: OrderDetail, input: z.infer<typeof Settle>) => {
  const order = unpaid(found);

  if (paidSum(order) !== order.totalAmount) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'Төлсөн дүн захиалгын дүнтэй тэнцэхгүй байна',
    });
  }

  if (input.billType === 'company' && !input.registerNumber) {
    throw new ORPCError('BAD_REQUEST', { message: 'Байгууллагын регистрийн дугаар оруулна уу' });
  }
};

/** Closes the sale by who takes its money: their cash-up counts it. */
const markPaid = async (
  tx: Tx,
  till: Till,
  order: OrderDetail,
  { billType, registerNumber, companyName, consumerNo }: z.infer<typeof Settle>,
) => {
  const now = new Date();
  const company = billType === 'company';

  const buyer: ReceiptBuyer = {
    billType,
    registerNumber: registerNumber ?? null,
    companyName: companyName ?? null,
    consumerNo: consumerNo ?? null,
  };

  await takeSold(tx, till.posId, order.items);

  if (issuesReceipts(till)) await queueReceipt(tx, till, order.id, buyer);

  await tx
    .update(orders)
    .set({
      billType,
      registerNumber: company ? buyer.registerNumber : null,
      companyName: company ? buyer.companyName : null,
      userId: till.userId,
      paidAt: now,
      updatedAt: now,
      syncState: 'pending',
      syncError: null,
      status: statusAfter({ paid: true, type: order.type }),
    })
    .where(eq(orders.id, order.id));
};

/**
 * Closes a sale its payments cover exactly, then issues the eBarimt receipt the buyer asked for. Its
 * invoices still waiting are cancelled before: one just paid is told while the buyer is here. A
 * receipt PosAPI refused or never got keeps the sale paid; the cashier sends it again from history.
 */
export const settle = async (till: Till, input: z.infer<typeof Settle>) => {
  // Refused, the sale keeps its invoices.
  checkSettled(await orderDetail(db, till.posId, input.id), input);
  await cancelWaitingInvoices(till, input.id);

  await changed(till, input.id, async (tx, order) => {
    checkSettled(order, input);
    await checkPaidOnce(tx, order);
    await markPaid(tx, till, order, input);
  });

  await sendWaiting(till, input.id);

  return orderDetail(db, till.posId, input.id);
};

/** Deletes an unpaid order, given the POS's order password when it has one. */
export const cancel = async (till: Till, { id, password }: z.infer<typeof CancelInput>) => {
  const { orderPassword } = till.config.pos;

  if (orderPassword && password !== orderPassword)
    throw new ORPCError('FORBIDDEN', { message: 'Баталгаажуулах нууц үг буруу байна' });

  unpaid(await orderDetail(db, till.posId, id));
  await cancelWaitingInvoices(till, id);

  await db.transaction(async (tx) => {
    const before = unpaid(await orderDetail(tx, till.posId, id));

    await checkNoneOnline(tx, id);
    await tx.delete(orders).where(eq(orders.id, id));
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
  await changed(till, input.id, (tx, order) => markReturned(tx, till, order, input));
  await sendWaiting(till, input.id);

  return orderDetail(db, till.posId, input.id);
};

const markReturned = async (
  tx: Tx,
  till: Till,
  order: OrderDetail,
  { cashAmount, paidAmounts, description }: z.infer<typeof ReturnInput>,
) => {
  if (!isAdmin(till.config, till.userId)) {
    throw new ORPCError('FORBIDDEN', { message: 'Захиалгыг зөвхөн админ буцаана' });
  }

  if (!order.paidAt)
    throw new ORPCError('BAD_REQUEST', { message: 'Төлөгдөөгүй захиалгыг цуцална уу' });

  if (order.status === 'return')
    throw new ORPCError('CONFLICT', { message: 'Захиалга буцаагдсан байна' });

  if (paidSum({ cashAmount, mobileAmount: 0, paidAmounts }) !== paidSum(order)) {
    throw new ORPCError('BAD_REQUEST', { message: 'Буцаах дүн төлсөн дүнтэй тэнцэх ёстой' });
  }

  const now = new Date();

  await queueReturns(tx, till, order.id);
  await putBack(tx, till.posId, order.items);
  await tx
    .update(orders)
    .set({
      status: 'return',
      returnInfo: {
        cashAmount,
        paidAmounts,
        returnedAt: now.toISOString(),
        returnedBy: till.userId,
        description,
      },
      updatedAt: now,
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
};
