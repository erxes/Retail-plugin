import { ORPCError } from '@orpc/server';
import { ReopenedAnswer, ReopenedCovers } from '@retail/api/pos-client';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { callRetail } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { covers } from '#/db/schema.ts';

/**
 * Opens again the cash-ups the office deleted in erxes and sent back (`reconf`), for the cashier
 * to correct and confirm; returns how many. Only one erxes had: a cash-up confirmed again and
 * still waiting to be pushed is the corrected one, which the push settles. Then tells erxes
 * which it has dealt with, the ones this hub no longer has among them.
 */
export const reopenSentBack = async (posId: string, token: string) => {
  const { ids } = await callRetail(token, '/covers/reopened', ReopenedCovers, undefined, {
    timeoutMs: 10_000,
  });

  if (!ids.length) return 0;

  const these = and(eq(covers.posId, posId), inArray(covers.id, ids), eq(covers.status, 'confirm'));

  const reopened = await db
    .update(covers)
    .set({ status: 'reconf', syncState: 'local', syncError: null })
    .where(and(these, eq(covers.syncState, 'synced')))
    .returning({ id: covers.id });

  const waiting = await db
    .select({ id: covers.id })
    .from(covers)
    .where(and(these, ne(covers.syncState, 'synced')));

  const settled = ids.filter((id) => !waiting.some((one) => one.id === id));

  if (settled.length) await callRetail(token, '/covers/reopened', ReopenedAnswer, { ids: settled });

  return reopened.length;
};

/** The same, but a hub that can't reach erxes just has none to open yet. */
export const reopenSentBackQuietly = (posId: string, token: string) =>
  reopenSentBack(posId, token).catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === 'SERVICE_UNAVAILABLE') return 0;

    throw error;
  });
