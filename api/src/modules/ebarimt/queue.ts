import { enqueueJob } from '@erxes/plugin-sdk';
import { and, eq, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import { inTurn, type Tx } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';
import { referenceOf } from '#/modules/selling/sync.ts';
import { keepsAny, keptLines, type Order } from './sale.ts';

export const EBARIMT_JOB = 'ebarimt.send';

const RETRY_AFTER_MS = 60_000;

/** Longer than a receipt is ever on its way: PosAPI has 30 s to answer (`posapi.ts`). */
export const ON_ITS_WAY_MS = 120_000;

export const queueJob = (tx: Tx, orgId: string, receiptId: string) =>
  enqueueJob(tx, {
    orgId,
    name: EBARIMT_JOB,
    payload: { receiptId },
    runAt: new Date(Date.now() + RETRY_AFTER_MS),
    dedupeKey: receiptId,
  });

interface Change {
  order: Order;
  key: string;
  userId: string;
}

const ofOrder = (order: Order) => {
  const { referenceType, referenceId } = referenceOf(order);

  return and(
    eq(ebarimtReceipts.referenceType, referenceType),
    eq(ebarimtReceipts.referenceId, referenceId),
  );
};

export const RETURNED_FIRST = 'The order was returned before its receipt was issued';

export const cancelUnissued = (tx: Tx, which: SQL | undefined, reason: string) =>
  tx
    .update(ebarimtReceipts)
    .set({ status: 'cancelled', error: reason, updatedAt: sql`now()` })
    .where(
      and(
        eq(ebarimtReceipts.kind, 'put'),
        eq(ebarimtReceipts.status, 'failed'),
        isNull(ebarimtReceipts.inactiveAt),
        which,
      ),
    )
    .returning({ id: ebarimtReceipts.id });

const queueIssue = async (tx: Tx, orgId: string, { order, key, userId }: Change) => {
  const [receipt] = await tx
    .insert(ebarimtReceipts)
    .values({
      orgId,
      key,
      kind: 'put',
      ...referenceOf(order),
      number: order.number,
      createdBy: userId,
    })
    .onConflictDoNothing()
    .returning({ id: ebarimtReceipts.id });

  if (!receipt) return [];

  await queueJob(tx, orgId, receipt.id);

  return [receipt.id];
};

export const queueReturns = async (tx: Tx, orgId: string, { order, key, userId }: Change) => {
  await cancelUnissued(tx, ofOrder(order), RETURNED_FIRST);

  const originals = await tx
    .select({ id: ebarimtReceipts.id })
    .from(ebarimtReceipts)
    .where(
      and(
        ofOrder(order),
        eq(ebarimtReceipts.kind, 'put'),
        isNull(ebarimtReceipts.inactiveAt),
        or(
          inArray(ebarimtReceipts.status, ['pending', 'unanswered']),
          and(eq(ebarimtReceipts.status, 'success'), isNotNull(ebarimtReceipts.billId)),
        ),
      ),
    );

  if (originals.length === 0) return [];

  const keyOf = (originalId: string) => `${key}:${originalId}`;

  const made = await tx
    .insert(ebarimtReceipts)
    .values(
      originals.map((original) => ({
        orgId,
        key: keyOf(original.id),
        kind: 'return' as const,
        ...referenceOf(order),
        number: order.number,
        returnOfId: original.id,
        createdBy: userId,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: ebarimtReceipts.id });

  await inTurn(made, ({ id }) => queueJob(tx, orgId, id));

  const all = await tx
    .select({ id: ebarimtReceipts.id })
    .from(ebarimtReceipts)
    .where(
      inArray(
        ebarimtReceipts.key,
        originals.map((original) => keyOf(original.id)),
      ),
    );

  return all.map((row) => row.id);
};

export const queueKept = async (tx: Tx, orgId: string, change: Change) =>
  keepsAny(await keptLines(tx, change.order))
    ? queueIssue(tx, orgId, change)
    : queueReturns(tx, orgId, change);
