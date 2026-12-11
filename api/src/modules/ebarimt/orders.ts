import { and, eq } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';
import { settingsOf } from '#/modules/b2b/settings.ts';
import { referenceOf } from '#/modules/selling/sync.ts';
import { queueKept, queueReturns } from './queue.ts';
import type { Order } from './sale.ts';
import { sendQuietly } from './send.ts';

export type AfterCommit = (work: () => Promise<void>) => void;

interface Change {
  orgId: string;
  userId: string;
  order: Order;
  key: string;
}

const hasReceipts = async (tx: Tx, order: Order) => {
  const { referenceType, referenceId } = referenceOf(order);

  const [found] = await tx
    .select({ id: ebarimtReceipts.id })
    .from(ebarimtReceipts)
    .where(
      and(
        eq(ebarimtReceipts.referenceType, referenceType),
        eq(ebarimtReceipts.referenceId, referenceId),
      ),
    )
    .limit(1);

  return Boolean(found);
};

const sendLater = (afterCommit: AfterCommit, orgId: string, ids: string[]) => {
  if (ids.length > 0) afterCommit(() => sendQuietly(orgId, ids));
};

export const receiptForPaid = async (tx: Tx, afterCommit: AfterCommit, change: Change) => {
  if (!(await settingsOf(tx)).ebarimt) return;

  sendLater(afterCommit, change.orgId, await queueKept(tx, change.orgId, change));
};

export const receiptForKept = async (tx: Tx, afterCommit: AfterCommit, change: Change) => {
  if (!(await hasReceipts(tx, change.order))) return;

  sendLater(afterCommit, change.orgId, await queueKept(tx, change.orgId, change));
};

export const receiptsBack = async (tx: Tx, afterCommit: AfterCommit, change: Change) =>
  sendLater(afterCommit, change.orgId, await queueReturns(tx, change.orgId, change));
