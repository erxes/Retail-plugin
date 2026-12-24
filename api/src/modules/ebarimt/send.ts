import type { PluginJobDelivery } from '@erxes/core-contract';
import { and, eq, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { heldBack, issueReceipt, type Outcome } from './issue.ts';
import { cancelUnissued, ON_ITS_WAY_MS } from './queue.ts';
import { recordReceipt, unreachable } from './register.ts';
import { returnReceipt } from './return.ts';

/** Whoever took a receipt to send before this has stopped. */
const STUCK = sql`now() - ${ON_ITS_WAY_MS} * interval '1 millisecond'`;

/** Who sends: the sale just saved (`send`), the job behind it, or a person from the list (`retry`). */
export type SendMode = 'send' | 'retry' | 'job';

/** What each may take. Only a person sends one again that PosAPI never answered for. */
const claimable = (mode: SendMode) => {
  const nobodyHas = or(isNull(ebarimtReceipts.sentAt), lt(ebarimtReceipts.sentAt, STUCK));
  const waiting = and(eq(ebarimtReceipts.status, 'pending'), nobodyHas);
  const failed = eq(ebarimtReceipts.status, 'failed');
  const unanswered = and(eq(ebarimtReceipts.status, 'unanswered'), nobodyHas);

  const taken = {
    send: waiting,
    job: or(waiting, and(failed, isNull(ebarimtReceipts.response))),
    retry: or(waiting, failed, unanswered),
  }[mode];

  return and(isNull(ebarimtReceipts.inactiveAt), taken);
};

/** An earlier receipt of the order is on its way: this one waits for what it replaces. */
const earlierOnItsWay = sql`exists (
  select 1 from ${ebarimtReceipts} earlier
  where earlier.org_id = ${ebarimtReceipts.orgId}
    and earlier.reference_type = ${ebarimtReceipts.referenceType}
    and earlier.reference_id = ${ebarimtReceipts.referenceId}
    and earlier.kind = 'put'
    and (earlier.status = 'pending' or (earlier.status = 'unanswered' and earlier.sent_at >= ${STUCK}))
    and earlier.created_at < ${ebarimtReceipts.createdAt})`;

const replacedBy = (
  id: string,
) => sql`(${ebarimtReceipts.referenceType}, ${ebarimtReceipts.referenceId}) =
  (select reference_type, reference_id from ${ebarimtReceipts} later where later.id = ${id} and later.kind = 'put')
  and ${ebarimtReceipts.createdAt} < (select created_at from ${ebarimtReceipts} later where later.id = ${id})`;

/** Takes the receipt to send, when nobody else has; one never answered for keeps saying so. */
const claim = (orgId: string, id: string, mode: SendMode) =>
  withOrg(orgId, async (tx) => {
    await cancelUnissued(tx, replacedBy(id), 'Replaced by a later receipt before it was issued');

    const [receipt] = await tx
      .update(ebarimtReceipts)
      .set({
        status: sql`case ${ebarimtReceipts.status} when 'unanswered' then 'unanswered' else 'pending' end`,
        // To the millisecond, as JavaScript reads it back: `goesOut` looks for it.
        sentAt: sql`date_trunc('milliseconds', now())`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(ebarimtReceipts.id, id),
          claimable(mode),
          or(ne(ebarimtReceipts.kind, 'put'), sql`not ${earlierOnItsWay}`),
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

  if (!receipt) return record(orgId, await heldBack(orgId, id));

  return record(
    orgId,
    receipt.kind === 'put'
      ? await issueReceipt(orgId, receipt, mode === 'retry')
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
