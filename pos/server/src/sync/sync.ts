import { ORPCError } from '@orpc/server';
import { and, count, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { isAdmin } from '#/auth/roles.ts';
import { clockOff } from '#/clock.ts';
import { connectionOf, CONNECTIONS } from '#/configs/cloud.ts';
import { reopenSentBackQuietly } from '#/covers/reopen.ts';
import { givenBack } from '#/covers/takings.ts';
import { db } from '#/db/client.ts';
import { covers, orders, poses } from '#/db/schema.ts';
import { sendLeft } from '#/ebarimt/send.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { OrderRow } from '#/orders/shapes.ts';
import { sendAgain } from './push.ts';

const SyncStatus = z.object({
  pending: z.int().min(0),
  synced: z.int().min(0),
  refused: z.array(
    OrderRow.pick({ id: true, number: true }).extend({ error: OrderRow.shape.syncError }),
  ),
  coversWaiting: z.int().min(0),
  /**
   * `offline`: erxes doesn't answer, so the till turns off what needs it. `disconnected`: erxes no
   * longer takes this device, so what it sells waits here until it is connected again.
   */
  connection: z.enum(CONNECTIONS),
  /**
   * Minutes this device's clock is ahead of the right time, negative when it is behind; null when it
   * is right, or nothing says otherwise.
   */
  clockOff: z.int().nullable(),
  /** The device's other POSes with sales or cash-ups erxes doesn't have, and how many. */
  elsewhere: z.array(
    createSelectSchema(poses)
      .pick({ id: true, name: true })
      .extend({ waiting: z.int().min(1) }),
  ),
});

const WAITS = ['pending', 'refused'] as const;

/**
 * What waits for the device's other POSes: a device set up elsewhere keeps what it sold before, and
 * the till open here says so.
 */
const waitingElsewhere = async (posId: string) => {
  const others = await db
    .select({
      id: poses.id,
      name: poses.name,
      orders: db.$count(orders, and(eq(orders.posId, poses.id), inArray(orders.syncState, WAITS))),
      covers: db.$count(covers, and(eq(covers.posId, poses.id), inArray(covers.syncState, WAITS))),
    })
    .from(poses)
    .where(ne(poses.id, posId));

  return others.flatMap(({ id, name, ...waits }) => {
    const waiting = waits.orders + waits.covers;

    return waiting ? [{ id, name, waiting }] : [];
  });
};

/** What the hub still has to send, what retail refused, and how it stands with erxes now. */
const status = tillProcedure.output(SyncStatus).handler(async ({ context: { till, pos } }) => {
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
    .where(and(eq(covers.posId, till.posId), inArray(covers.syncState, WAITS)));

  // Erxes' answer says the time too.
  const connection = await connectionOf(till);

  return {
    pending: states.find((one) => one.state === 'pending')?.value ?? 0,
    synced: states.find((one) => one.state === 'synced')?.value ?? 0,
    refused,
    coversWaiting: coversWaiting?.value ?? 0,
    connection,
    clockOff: await clockOff(pos),
    elsewhere: await waitingElsewhere(till.posId),
  };
});

/**
 * Sends what is waiting now, tax receipts first as their orders go with them, refused orders again,
 * and opens the cash-ups erxes sent back.
 */
const now = tillProcedure
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ context: { till } }) => {
    await sendLeft({ posId: till.posId });
    await sendAgain(till);
    await reopenSentBackQuietly(till);

    return { ok: true };
  });

const BATCH = 500;

/**
 * The orders the cleanup may delete: ones in a confirmed cash-up erxes has, a returned one's return
 * too, and ones no cashier took. Any other a cash-up still has to count, though its cashier has made
 * none at this till yet.
 */
const deletable = async (posId: string, before: Date) => {
  const sent = await db
    .select({
      id: orders.id,
      userId: orders.userId,
      paidAt: orders.paidAt,
      returnInfo: orders.returnInfo,
    })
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
    })
    .from(covers)
    .where(
      and(eq(covers.posId, posId), eq(covers.status, 'confirm'), eq(covers.syncState, 'synced')),
    );

  const found = sent.map((order) => {
    const back = givenBack(order);

    const counts = [
      { userId: order.userId, at: order.paidAt },
      { userId: back?.givenBy, at: back?.at },
    ].flatMap(({ userId, at }) =>
      userId && at
        ? [cashUps.find((one) => one.userId === userId && one.beginAt <= at && at <= one.endAt)?.id]
        : [],
    );

    return { id: order.id, counts };
  });

  const done = found.filter(({ counts }) => !counts.includes(undefined));

  return {
    ids: done.map(({ id }) => id),
    covers: [...new Set(done.flatMap(({ counts }) => counts.flatMap((id) => id ?? [])))],
  };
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
    if (!isAdmin(till.config, till.userId)) {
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
