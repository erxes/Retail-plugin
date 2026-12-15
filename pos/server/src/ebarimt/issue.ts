import { randomUUID } from 'node:crypto';
import { ORPCError } from '@orpc/server';
import { deleteReceipt, putReceipt } from '@retail/api/ebarimt';
import { TaxpayerCompany } from '@retail/api/pos-client';
import { and, asc, eq, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { callRetail } from '#/configs/cloud.ts';
import { db, type Tx } from '#/db/client.ts';
import { orders, receipts } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { orderDetail, type OrderDetail } from '#/orders/queries.ts';
import type { Till } from '#/orders/save.ts';
import { buildSale } from './sale.ts';

// The hub issues a paid order's eBarimt receipt at the shop's PosAPI (`config.ebarimt.posApiUrl`,
// on the shop's own machine, so it works offline) and returns it when the order is returned. The
// receipt is made pending in the paid order's own transaction, then sent once that commits; a
// failure stays on it, with why, for the cashier to send it again from history.

export type Receipt = typeof receipts.$inferSelect;

/** A send this old was interrupted: another may take the receipt over. */
const STUCK_MS = 2 * 60_000;

const TIN = /^(\d{11}|\d{12}|\d{14})$/;

/** Whether the POS's paid orders get a receipt: it issues them, and core's config is on. */
export const issuesReceipts = (till: Pick<Till, 'config'>) =>
  till.config.pos.issueEbarimt && Boolean(till.config.ebarimt);

/** Who the receipt is for, as the cashier settled the order. */
export interface ReceiptBuyer {
  billType: 'person' | 'company';
  registerNumber: string | null;
  companyName: string | null;
  consumerNo: string | null;
}

/** Makes the paid order's receipt, pending, in the transaction that pays it. */
export const queueReceipt = async (tx: Tx, till: Till, orderId: string, buyer: ReceiptBuyer) => {
  const now = new Date();
  const company = buyer.billType === 'company';

  await tx.insert(receipts).values({
    id: randomUUID(),
    posId: till.posId,
    orderId,
    kind: 'put',
    ebarimtId: till.config.ebarimt?.id ?? null,
    type: company ? 'B2B_RECEIPT' : 'B2C_RECEIPT',
    registerNumber: company ? buyer.registerNumber : null,
    customerName: company ? buyer.companyName : null,
    consumerNo: company ? null : buyer.consumerNo,
    createdBy: till.userId,
    createdAt: now,
    updatedAt: now,
  });
};

/** The order goes to retail again, with its receipts as they are now. */
const pushAgain = (orderId: string) =>
  db
    .update(orders)
    .set({ syncState: 'pending', syncError: null, updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), isNotNull(orders.paidAt)));

const update = async (id: string, fields: Partial<typeof receipts.$inferInsert>) => {
  await db
    .update(receipts)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(receipts.id, id));
};

/** Takes a waiting, failed or interrupted receipt for one send; null when another send has it. */
const claim = async (posId: string, id: string) => {
  const now = new Date();

  const [taken] = await db
    .update(receipts)
    .set({ status: 'pending', error: null, sentAt: now, updatedAt: now })
    .where(
      and(
        eq(receipts.posId, posId),
        eq(receipts.id, id),
        isNull(receipts.inactiveAt),
        or(
          eq(receipts.status, 'failed'),
          and(
            eq(receipts.status, 'pending'),
            or(isNull(receipts.sentAt), lt(receipts.sentAt, new Date(now.getTime() - STUCK_MS))),
          ),
        ),
      ),
    )
    .returning();

  return taken ?? null;
};

/** The company's tax number: the one the cashier gave, or the tax office's for its register. */
const companyOf = async (till: Till, receipt: Receipt) => {
  const no = receipt.registerNumber ?? '';

  if (receipt.customerTin) return { tin: receipt.customerTin, name: receipt.customerName };

  if (TIN.test(no)) return { tin: no, name: receipt.customerName };

  const found = await callRetail(till.token, '/companies/find', TaxpayerCompany, { no });

  return { tin: found.tin, name: found.name ?? receipt.customerName };
};

const buyerOf = async (till: Till, receipt: Receipt) => {
  if (receipt.type === 'B2B_RECEIPT') {
    const company = await companyOf(till, receipt);

    return {
      type: 'B2B_RECEIPT' as const,
      customerTin: company.tin,
      customerName: company.name,
      consumerNo: null,
    };
  }

  return {
    type: 'B2C_RECEIPT' as const,
    customerTin: null,
    customerName: null,
    consumerNo:
      receipt.consumerNo && /^\d{8}$/.test(receipt.consumerNo) ? receipt.consumerNo : null,
  };
};

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'The receipt could not be built';

/** Builds the receipt from the paid order and sends it to PosAPI; what happened stays on it. */
const issue = async (till: Till, receipt: Receipt, order: OrderDetail) => {
  const taxpayer = till.config.ebarimt;

  if (!taxpayer) throw new Error('eBarimt is off for this POS: sync its config');

  if (till.config.currency !== 'MNT') throw new Error('eBarimt takes receipts in MNT only');

  const buyer = await buyerOf(till, receipt);

  const built = buildSale(till.config, taxpayer, order, {
    buyerType: buyer.type,
    customerTin: buyer.customerTin,
    customerName: buyer.customerName,
    consumerNo: buyer.consumerNo,
  });

  if (!built) throw new Error('The order has no lines to put on a receipt');

  const fields = { ...buyer, ebarimtId: taxpayer.id };

  const result = await putReceipt(taxpayer.posApiUrl, built.request);
  const sent = { ...fields, ...built.totals, request: built.request };

  if (!result.ok) {
    logger.warn({ receiptId: receipt.id, error: result.error }, 'eBarimt receipt failed');
    await update(receipt.id, {
      ...sent,
      status: 'failed',
      error: result.error,
      response: result.response,
    });

    return;
  }

  const { ok: _ok, response, ...bill } = result;

  await update(receipt.id, { ...sent, ...bill, status: 'success', response });
};

/** Sends the receipt to PosAPI unless another send has it; a problem stays on it, never thrown. */
const sendPut = async (till: Till, id: string) => {
  const receipt = await claim(till.posId, id);

  if (!receipt) return;

  try {
    await issue(till, receipt, await orderDetail(db, till.posId, receipt.orderId));
  } catch (error) {
    logger.warn({ err: error, receiptId: id }, 'eBarimt receipt not issued');
    await update(id, { status: 'failed', error: describe(error) });
  }

  await pushAgain(receipt.orderId);
};

/** Gives an issued receipt back at PosAPI: the return succeeds, or keeps why it failed. */
const sendReturn = async (till: Till, id: string) => {
  const giveBack = await claim(till.posId, id);

  if (!giveBack) return;

  const posApiUrl = till.config.ebarimt?.posApiUrl;

  const failure =
    posApiUrl && giveBack.billId && giveBack.billDate
      ? await deleteReceipt(posApiUrl, { id: giveBack.billId, date: giveBack.billDate })
      : { error: 'eBarimt is off for this POS: sync its config', reached: false };

  if (failure) {
    logger.warn({ receiptId: id, error: failure.error }, 'eBarimt return failed');
    await update(id, { status: 'failed', error: failure.error });
  } else {
    await db.transaction(async (tx) => {
      const now = new Date();

      await tx
        .update(receipts)
        .set({ status: 'success', error: null, updatedAt: now })
        .where(eq(receipts.id, id));

      if (giveBack.returnOfId) {
        await tx
          .update(receipts)
          .set({ inactiveAt: now, updatedAt: now })
          .where(eq(receipts.id, giveBack.returnOfId));
      }
    });
  }

  await pushAgain(giveBack.orderId);
};

/** Sends one receipt or return again, as the cashier asked from history. */
export const sendReceipt = (till: Till, receipt: Pick<Receipt, 'id' | 'kind'>) =>
  receipt.kind === 'put' ? sendPut(till, receipt.id) : sendReturn(till, receipt.id);

/** Sends the order's waiting receipts and returns, oldest first, after the change that made them. */
export const sendWaiting = async (till: Till, orderId: string) => {
  const waiting = await db
    .select({ id: receipts.id, kind: receipts.kind })
    .from(receipts)
    .where(
      and(
        eq(receipts.orderId, orderId),
        eq(receipts.status, 'pending'),
        isNull(receipts.inactiveAt),
        isNull(receipts.sentAt),
      ),
    )
    .orderBy(asc(receipts.createdAt));

  await waiting.reduce(
    (previous, receipt) => previous.then(() => sendReceipt(till, receipt)),
    Promise.resolve(),
  );
};

/**
 * In the transaction that returns the order: a return for each issued receipt, and the ones never
 * issued stop counting. A receipt being sent right now holds the return back.
 */
export const queueReturns = async (tx: Tx, till: Till, orderId: string) => {
  const now = new Date();

  const issued = await tx
    .select()
    .from(receipts)
    .where(
      and(eq(receipts.orderId, orderId), eq(receipts.kind, 'put'), isNull(receipts.inactiveAt)),
    );

  const sending = issued.some(
    (receipt) =>
      receipt.status === 'pending' &&
      receipt.sentAt &&
      now.getTime() - receipt.sentAt.getTime() < STUCK_MS,
  );

  if (sending) {
    throw new ORPCError('CONFLICT', {
      message: 'И-баримт илгээгдэж байна: түр хүлээгээд дахин буцаана уу',
    });
  }

  const returned = issued.filter((receipt) => receipt.status === 'success' && receipt.billId);
  const dropped = issued.filter((receipt) => !returned.includes(receipt));

  await Promise.all(
    dropped.map((receipt) =>
      tx
        .update(receipts)
        .set({
          inactiveAt: now,
          updatedAt: now,
          error: 'Буцаагдсан тул илгээгээгүй',
          status: receipt.status === 'pending' ? 'failed' : receipt.status,
        })
        .where(eq(receipts.id, receipt.id)),
    ),
  );

  if (returned.length) {
    await tx.insert(receipts).values(
      returned.map((receipt) => ({
        id: randomUUID(),
        posId: till.posId,
        orderId,
        kind: 'return' as const,
        returnOfId: receipt.id,
        ebarimtId: receipt.ebarimtId,
        type: receipt.type,
        customerTin: receipt.customerTin,
        customerName: receipt.customerName,
        consumerNo: receipt.consumerNo,
        totalAmount: receipt.totalAmount,
        totalVat: receipt.totalVat,
        totalCityTax: receipt.totalCityTax,
        billId: receipt.billId,
        billDate: receipt.billDate,
        createdBy: till.userId,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }
};
