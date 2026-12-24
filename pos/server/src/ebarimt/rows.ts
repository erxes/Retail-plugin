import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { PosLink } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { orders, receipts } from '#/db/schema.ts';
import type { Till } from '#/orders/save.ts';

export type Receipt = typeof receipts.$inferSelect;

/** What a receipt is sent with: the POS and its config, whoever asks. */
export type Issuer = PosLink & Pick<Till, 'config'>;

/** A receipt, or a return, still to be sent: waiting, or failed, and not given up. */
export const openReceipt = async (posId: string, id: string) => {
  const [receipt] = await db
    .select()
    .from(receipts)
    .where(
      and(
        eq(receipts.posId, posId),
        eq(receipts.id, id),
        inArray(receipts.status, ['pending', 'failed']),
        isNull(receipts.inactiveAt),
      ),
    );

  return receipt ?? null;
};

/** The order goes to retail again with its receipts as they are now, and waits for them to be done. */
const waiting = (now: Date) => ({
  syncState: 'pending' as const,
  syncError: null,
  updatedAt: now,
});

/**
 * Marks the receipt gone out, right before it is: should the hub stop meanwhile, the next one knows
 * its answer never came. False when it was given up in the meantime: then it does not go.
 */
export const goesOut = ({ id, orderId }: Receipt) =>
  db.transaction(async (tx) => {
    const now = new Date();

    const [taken] = await tx
      .update(receipts)
      .set({ status: 'pending', error: null, sentAt: now, updatedAt: now })
      .where(and(eq(receipts.id, id), ne(receipts.status, 'success'), isNull(receipts.inactiveAt)))
      .returning({ id: receipts.id });

    if (taken) await tx.update(orders).set(waiting(now)).where(eq(orders.id, orderId));

    return Boolean(taken);
  });

/** Keeps what came of the receipt; a return that went through ends the receipt it gave back. */
export const keepOutcome = (
  { id, orderId, returnOfId }: Receipt,
  outcome: Partial<typeof receipts.$inferInsert>,
) =>
  db.transaction(async (tx) => {
    const now = new Date();

    await tx
      .update(receipts)
      .set({ ...outcome, updatedAt: now })
      .where(eq(receipts.id, id));

    if (returnOfId && outcome.status === 'success') {
      await tx
        .update(receipts)
        .set({ inactiveAt: now, updatedAt: now })
        .where(eq(receipts.id, returnOfId));
    }

    await tx.update(orders).set(waiting(now)).where(eq(orders.id, orderId));
  });

/** On a receipt PosAPI never answered for: another could make two of one sale. */
export const MAYBE_ISSUED =
  'PosAPI хариу өгөөгүй: баримт аль хэдийн гарсан байж магадгүй тул шалгаад дахин илгээнэ үү';

/** On a return PosAPI never answered for. */
export const MAYBE_GIVEN_BACK =
  'PosAPI хариу өгөөгүй: баримт аль хэдийн буцсан байж магадгүй тул шалгаад дахин илгээнэ үү';

/** On the return of a receipt that may have been issued: the hub never heard its number. */
export const BY_HAND =
  'Баримт гарсан эсэх нь мэдэгдэхгүй, дугааргүй тул кассаас буцаах боломжгүй: и-баримтын системээс шалгаж, гарсан бол тэндээс буцаана уу';

/** The receipt's error when the config names no taxpayer, as the cashier reads it in history. */
export const OFF = 'Энэ касст и-баримт идэвхгүй байна: «Тохиргоо татах» дараад дахин илгээнэ үү';
