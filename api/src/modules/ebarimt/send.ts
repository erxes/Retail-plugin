import type { PluginJobDelivery } from '@erxes/core-contract';
import { and, eq, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { issueReceipt, type Outcome } from './issue.ts';
import { cancelUnissued } from './queue.ts';
import { recordReceipt, unreachable } from './register.ts';
import { returnReceipt } from './return.ts';

const STUCK = sql`now() - interval '2 minutes'`;

export type SendMode = 'send' | 'retry' | 'job';

const claimable = (mode: SendMode) => {
  const fresh = and(
    eq(ebarimtReceipts.status, 'pending'),
    or(isNull(ebarimtReceipts.sentAt), lt(ebarimtReceipts.sentAt, STUCK)),
  );

  const failed = eq(ebarimtReceipts.status, 'failed');

  const taken =
    mode === 'send'
      ? fresh
      : or(fresh, mode === 'retry' ? failed : and(failed, isNull(ebarimtReceipts.response)));

  return and(isNull(ebarimtReceipts.inactiveAt), taken);
};

const earlierPending = sql`exists (
  select 1 from ${ebarimtReceipts} earlier
  where earlier.org_id = ${ebarimtReceipts.orgId}
    and earlier.reference_type = ${ebarimtReceipts.referenceType}
    and earlier.reference_id = ${ebarimtReceipts.referenceId}
    and earlier.kind = 'put' and earlier.status = 'pending'
    and earlier.created_at < ${ebarimtReceipts.createdAt})`;

const replacedBy = (
  id: string,
) => sql`(${ebarimtReceipts.referenceType}, ${ebarimtReceipts.referenceId}) =
  (select reference_type, reference_id from ${ebarimtReceipts} later where later.id = ${id} and later.kind = 'put')
  and ${ebarimtReceipts.createdAt} < (select created_at from ${ebarimtReceipts} later where later.id = ${id})`;

const claim = (orgId: string, id: string, mode: SendMode) =>
  withOrg(orgId, async (tx) => {
    await cancelUnissued(tx, replacedBy(id), 'Replaced by a later receipt before it was issued');

    const [receipt] = await tx
      .update(ebarimtReceipts)
      .set({ status: 'pending', error: null, sentAt: sql`now()`, updatedAt: sql`now()` })
      .where(
        and(
          eq(ebarimtReceipts.id, id),
          claimable(mode),
          or(ne(ebarimtReceipts.kind, 'put'), sql`not ${earlierPending}`),
        ),
      )
      .returning();

    return receipt ?? null;
  });

const record = async (orgId: string, outcome: Outcome): Promise<Outcome> => {
  if (outcome.receipt?.status !== 'success') return outcome;

  try {
    const coreReceiptId = await recordReceipt(orgId, outcome.receipt.id);

    return { ...outcome, receipt: { ...outcome.receipt, coreReceiptId } };
  } catch (error) {
    if (unreachable(error)) {
      logger.warn(
        { err: error, orgId, receiptId: outcome.receipt.id },
        'eBarimt receipt not in core yet',
      );

      return { ...outcome, retryable: true };
    }

    logger.error(
      { err: error, orgId, receiptId: outcome.receipt.id },
      'core refused the eBarimt receipt',
    );

    return outcome;
  }
};

export const sendReceipt = async (orgId: string, id: string, mode: SendMode): Promise<Outcome> => {
  const receipt = await claim(orgId, id, mode);

  if (!receipt) {
    const [current] = await withOrg(orgId, (tx) =>
      tx.select().from(ebarimtReceipts).where(eq(ebarimtReceipts.id, id)),
    );

    const held = {
      receipt: current ?? null,
      retryable: mode === 'job' && current?.status === 'pending',
    };

    return record(orgId, held);
  }

  return record(
    orgId,
    receipt.kind === 'put'
      ? await issueReceipt(orgId, receipt)
      : await returnReceipt(orgId, receipt),
  );
};

export const sendQuietly = (orgId: string, ids: string[]) =>
  ids.reduce<Promise<void>>(
    (done, id) =>
      done.then(() =>
        sendReceipt(orgId, id, 'send').then(
          () => undefined,
          (error: unknown) => {
            logger.error(
              { err: error, orgId, receiptId: id },
              'eBarimt receipt not sent; the job retries',
            );
          },
        ),
      ),
    Promise.resolve(),
  );

const Payload = z.object({ receiptId: z.string() });

export const runEbarimtJob = async (job: PluginJobDelivery) => {
  const payload = Payload.safeParse(job.payload);

  if (!payload.success) {
    logger.error({ jobId: job.jobId, payload: job.payload }, 'eBarimt job payload invalid');

    return;
  }

  const { receipt, retryable } = await sendReceipt(job.orgId, payload.data.receiptId, 'job');

  if (retryable) throw new Error(`eBarimt receipt not settled: ${receipt?.error ?? 'pending'}`);
};
