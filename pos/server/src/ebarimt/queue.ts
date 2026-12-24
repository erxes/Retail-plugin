import { ORPCError } from '@orpc/server';
import { and, eq, isNull } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { receipts } from '#/db/schema.ts';
import type { Till } from '#/orders/save.ts';
import { BY_HAND, type Receipt } from './rows.ts';

// A paid order's receipt, and a returned one's return, are made pending in the order's own
// transaction, then sent once that commits (`send.ts`).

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
    id: crypto.randomUUID(),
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

/** Whether the receipt was issued, and under which number, as far as the hub knows. */
const fateOf = ({ status, billId, billDate, sentAt }: Receipt) => {
  if (status === 'success') return billId && billDate ? 'issued' : 'unsure';

  if (status === 'pending') return sentAt ? 'sending' : 'never sent';

  return sentAt ? 'unsure' : 'never sent';
};

const returnOf = (till: Till, receipt: Receipt, now: Date): typeof receipts.$inferInsert => ({
  id: crypto.randomUUID(),
  posId: till.posId,
  orderId: receipt.orderId,
  kind: 'return',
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
});

/**
 * In the transaction that returns the order: a return for each issued receipt, and the ones never
 * sent stop counting. One that may have been issued has no number to give it back by: its return
 * says so, for a person to do. A receipt being sent right now holds the order's return back.
 */
export const queueReturns = async (tx: Tx, till: Till, orderId: string) => {
  const now = new Date();

  const made = await tx
    .select()
    .from(receipts)
    .where(
      and(eq(receipts.orderId, orderId), eq(receipts.kind, 'put'), isNull(receipts.inactiveAt)),
    );

  const of = (fate: ReturnType<typeof fateOf>) =>
    made.filter((receipt) => fateOf(receipt) === fate);

  if (of('sending').length) {
    throw new ORPCError('CONFLICT', {
      message: 'И-баримт илгээгдэж байна: түр хүлээгээд дахин буцаана уу',
    });
  }

  const stop = (receipt: Receipt, fields: Partial<typeof receipts.$inferInsert>) =>
    tx
      .update(receipts)
      .set({ ...fields, inactiveAt: now, updatedAt: now })
      .where(eq(receipts.id, receipt.id));

  await Promise.all([
    ...of('never sent').map((receipt) =>
      stop(receipt, { status: 'failed', error: 'Буцаагдсан тул илгээгээгүй' }),
    ),
    ...of('unsure').map((receipt) => stop(receipt, {})),
  ]);

  const returns = [
    ...of('issued').map((receipt) => returnOf(till, receipt, now)),
    ...of('unsure').map((receipt) => ({
      ...returnOf(till, receipt, now),
      status: 'failed' as const,
      error: BY_HAND,
    })),
  ];

  if (returns.length) await tx.insert(receipts).values(returns);
};
