import { ORPCError } from '@orpc/server';
import { and, count, eq, inArray, isNotNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { erxesAnswers } from '#/configs/cloud.ts';
import { pullChanged, savePos } from '#/configs/stored.ts';
import { reopenSentBack, reopenSentBackQuietly } from '#/covers/reopen.ts';
import { db } from '#/db/client.ts';
import { covers, orders, poses } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { OrderRow } from '#/orders/shapes.ts';
import { refreshStock } from '#/remainders/remainders.ts';
import { pushOutbox } from './push.ts';

const PUSH_EVERY = 30_000;

/** How often the hub asks erxes whether a POS's config changed: a cheap question. */
const CHECK_EVERY = 30_000;

const PULL_EVERY = 60 * 60_000;

/** How often each POS's stock is fetched again from retail. */
const STOCK_EVERY = 60_000;

const SyncStatus = z.object({
  pending: z.int().min(0),
  synced: z.int().min(0),
  refused: z.array(
    OrderRow.pick({ id: true, number: true }).extend({ error: OrderRow.shape.syncError }),
  ),
  coversWaiting: z.int().min(0),
  /** Whether erxes answers now: offline, the till turns off what needs it. */
  online: z.boolean(),
});

/** What the hub still has to send, what sales refused, and whether erxes answers now. */
const status = tillProcedure.output(SyncStatus).handler(async ({ context: { till } }) => {
  const states = await db
    .select({ state: orders.syncState, value: count() })
    .from(orders)
    .where(eq(orders.posId, till.posId))
    .groupBy(orders.syncState);

  const refused = await db
    .select({ id: orders.id, number: orders.number, error: orders.syncError })
    .from(orders)
    .where(and(eq(orders.posId, till.posId), eq(orders.syncState, 'refused')))
    .limit(50);

  const [coversWaiting] = await db
    .select({ value: count() })
    .from(covers)
    .where(and(eq(covers.posId, till.posId), inArray(covers.syncState, ['pending', 'refused'])));

  return {
    pending: states.find((one) => one.state === 'pending')?.value ?? 0,
    synced: states.find((one) => one.state === 'synced')?.value ?? 0,
    refused,
    coversWaiting: coversWaiting?.value ?? 0,
    online: await erxesAnswers(till.token),
  };
});

/** Sends what is waiting now, refused orders again, and opens the cash-ups erxes sent back. */
const now = tillProcedure
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ context: { till } }) => {
    await db
      .update(orders)
      .set({ syncState: 'pending' })
      .where(and(eq(orders.posId, till.posId), eq(orders.syncState, 'refused')));
    await db
      .update(covers)
      .set({ syncState: 'pending' })
      .where(and(eq(covers.posId, till.posId), eq(covers.syncState, 'refused')));
    await pushOutbox(till.posId);
    await reopenSentBackQuietly(till.posId, till.token);

    return { ok: true };
  });

const BATCH = 500;

/**
 * The orders the cleanup may delete: ones a cash-up erxes has counted, ones no cashier took, and
 * a cashier's who has never made a cash-up. A cashier's orders not yet in a confirmed cash-up
 * stay, or it would count less than was sold.
 */
const deletable = async (posId: string, before: Date) => {
  const sent = await db
    .select({ id: orders.id, userId: orders.userId, paidAt: orders.paidAt })
    .from(orders)
    .where(
      and(
        eq(orders.posId, posId),
        eq(orders.syncState, 'synced'),
        isNotNull(orders.paidAt),
        lt(orders.paidAt, before),
      ),
    );

  const cashUps = await db
    .select({
      id: covers.id,
      userId: covers.userId,
      beginAt: covers.beginAt,
      endAt: covers.endAt,
      status: covers.status,
      syncState: covers.syncState,
    })
    .from(covers)
    .where(eq(covers.posId, posId));

  const counted = new Set<string>();

  const ids = sent.flatMap((order) => {
    const theirs = cashUps.filter((one) => one.userId === order.userId);

    const cover = theirs.find(
      (one) =>
        one.status === 'confirm' &&
        one.syncState === 'synced' &&
        order.paidAt &&
        one.beginAt <= order.paidAt &&
        order.paidAt <= one.endAt,
    );

    if (cover) counted.add(cover.id);

    return cover || !order.userId || !theirs.length ? [order.id] : [];
  });

  return { ids, covers: [...counted] };
};

/**
 * Deletes orders erxes already has, paid before the day given, to keep the hub small: an admin's
 * to do, and only the ones no cash-up still has to count (`deletable`). A cash-up whose orders
 * went is marked, so its amounts aren't fetched again from what is left.
 */
const deleteOrders = tillProcedure
  .input(z.object({ before: z.coerce.date() }))
  .output(z.object({ deleted: z.int().min(0) }))
  .handler(async ({ context: { till }, input }) => {
    if (!till.config.pos.adminIds.includes(till.userId)) {
      throw new ORPCError('FORBIDDEN', { message: 'Захиалгыг зөвхөн админ устгана' });
    }

    const found = await deletable(till.posId, input.before);

    await db.transaction(async (tx) => {
      const batches = Array.from({ length: Math.ceil(found.ids.length / BATCH) }, (_, index) =>
        found.ids.slice(index * BATCH, (index + 1) * BATCH),
      );

      await Promise.all(batches.map((ids) => tx.delete(orders).where(inArray(orders.id, ids))));

      if (found.covers.length) {
        await tx
          .update(covers)
          .set({ ordersDeletedAt: new Date() })
          .where(inArray(covers.id, found.covers));
      }
    });

    return { deleted: found.ids.length };
  });

export const syncProcedures = { status, now, deleteOrders };

/**
 * Runs `run` every `ms`, one round at a time: a round still going when the next is due skips it,
 * so a slow push or pull never runs twice at once. A failed round waits for the next.
 */
const every = (ms: number, job: string, run: () => Promise<unknown>) => {
  let running = false;

  return setInterval(() => {
    if (running) return;

    running = true;
    void run()
      .catch((error: unknown) => {
        logger.warn({ err: error, job }, 'sync waits for the next round');
      })
      .finally(() => {
        running = false;
      });
  }, ms);
};

/**
 * Pushes the outbox every 30 s, pulls each POS's config whose revision in erxes moved, and fetches
 * the stock every minute. Every
 * hour it pulls each config anyway, for what erxes counts no revision for (core's categories,
 * rates and gateways), opens the cash-ups erxes sent back, and sends again the ones it refused.
 * stop() ends them.
 */
export const startSync = () => {
  const timers = [
    every(PUSH_EVERY, 'push', () => pushOutbox()),
    every(CHECK_EVERY, 'config', pullChanged),
    every(STOCK_EVERY, 'stock', () => refreshStock()),
    every(PULL_EVERY, 'pull', async () => {
      const all = await db.select({ id: poses.id, token: poses.token }).from(poses);

      // A cash-up erxes refused goes again: what refused it may have passed.
      await db.update(covers).set({ syncState: 'pending' }).where(eq(covers.syncState, 'refused'));

      await Promise.all(
        all.map(async (pos) => {
          await savePos(pos.token);
          await reopenSentBack(pos.id, pos.token);
        }),
      );
    }),
  ];

  return () => {
    for (const timer of timers) clearInterval(timer);
  };
};
