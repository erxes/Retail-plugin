import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import {
  orderLines,
  orderPayments,
  orders,
  returnLines,
  returns,
  tripHandovers,
  tripStops,
  trips,
} from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedTrip } from './rows.ts';

// What a trip's driver owes at its end is the cash the stops took and the goods that ride back;
// who takes them in counts them. A shortfall stays open until it is made up, or someone who keeps
// credit writes it off with why.

const { orgId: _orgId, ...handoverColumns } = getTableColumns(tripHandovers);

const Handover = createSelectSchema(tripHandovers).omit({ orgId: true });

const Settlement = z.object({
  tripId: z.string(),
  /** The cash the trip's stops took, in minor units. */
  expected: z.number(),
  handed: z.number(),
  writtenOff: z.number(),
  /** What the driver still owes: above 0 is short. */
  difference: z.number(),
  /** Transfers the trip's shops made that the account has not shown yet. */
  pendingTransfers: z.number(),
  /** Goods still to come back: refused lines not counted in, failed stops not taken back. */
  goodsOut: z.number(),
  settledAt: z.date().nullable(),
  entries: z.array(Handover),
});

const settleErrors = {
  OWN_CASH: { status: 403, message: 'A driver does not take in their own cash' },
  OVER: { status: 409, message: 'More than the driver owes' },
  NOT_ON_ROAD: { status: 409, message: 'A trip hands over its cash once it is loaded' },
};

const amountOf = (expr: ReturnType<typeof sql>) => sql`coalesce(${expr}, 0)`.mapWith(Number);

export const settlementOf = async (tx: Tx, tripId: string) => {
  const [cash] = await tx
    .select({
      expected: amountOf(
        sql`sum(${orderPayments.amount}) filter (where ${orderPayments.method} = 'cash')`,
      ),
      pending: amountOf(
        sql`sum(${orderPayments.amount}) filter (where ${orderPayments.method} = 'transfer' and ${orderPayments.status} = 'pending')`,
      ),
    })
    .from(orderPayments)
    .where(
      sql`${orderPayments.tripId} = ${tripId} or (${orderPayments.method} = 'transfer' and ${orderPayments.orderId} in (select ${tripStops.orderId} from ${tripStops} where ${tripStops.tripId} = ${tripId}))`,
    );

  const entries = await tx
    .select(handoverColumns)
    .from(tripHandovers)
    .where(eq(tripHandovers.tripId, tripId))
    .orderBy(asc(tripHandovers.createdAt));

  const [refused] = await tx
    .select({
      quantity: amountOf(sql`sum(${returnLines.quantity})`),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(
      and(
        eq(returns.status, 'received'),
        sql`${returns.checkedAt} is null`,
        sql`${returns.orderId} in (select ${tripStops.orderId} from ${tripStops} where ${tripStops.tripId} = ${tripId})`,
      ),
    );

  const [failed] = await tx
    .select({
      quantity: amountOf(
        sql`sum((select sum(${orderLines.quantity}) from ${orderLines} where ${orderLines.orderId} = ${tripStops.orderId}))`,
      ),
    })
    .from(tripStops)
    .innerJoin(orders, eq(orders.id, tripStops.orderId))
    .where(
      and(
        eq(tripStops.tripId, tripId),
        sql`${tripStops.failedAt} is not null and ${tripStops.backAt} is null`,
        sql`not exists (select 1 from ${tripStops} later where later.order_id = ${tripStops.orderId} and later.created_at > ${tripStops.createdAt})`,
      ),
    );

  const [trip] = await tx
    .select({ settledAt: trips.settledAt })
    .from(trips)
    .where(eq(trips.id, tripId));

  const expected = cash?.expected ?? 0;

  const handed = entries
    .filter((entry) => entry.kind === 'cash')
    .reduce((sum, entry) => sum + entry.amount, 0);

  const writtenOff = entries
    .filter((entry) => entry.kind === 'writeoff')
    .reduce((sum, entry) => sum + entry.amount, 0);

  return {
    tripId,
    expected,
    handed,
    writtenOff,
    difference: expected - handed - writtenOff,
    pendingTransfers: cash?.pending ?? 0,
    goodsOut: (refused?.quantity ?? 0) + (failed?.quantity ?? 0),
    settledAt: trip?.settledAt ?? null,
    entries,
  };
};

const settlement = reads(PERMISSIONS.tripManage, PERMISSIONS.tripDrive, PERMISSIONS.creditView)
  .route({
    method: 'GET',
    summary:
      'What a trip’s driver hands over: the cash its stops took, what was counted in and written off, and goods still to come back',
  })
  .input(z.object({ id: z.string() }))
  .output(Settlement)
  .handler(async ({ input, context: { tx, member } }) => {
    const trip = await lockedTrip(tx, input.id);

    if (trip.driverId !== member.userId) await checkReach(member, trip.branchId);

    return settlementOf(tx, input.id);
  });

/** The trip, locked, as someone other than its driver takes its cash in. */
const takenIn = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  id: string,
  errors: { OWN_CASH: () => Error; NOT_ON_ROAD: () => Error },
) => {
  const trip = await lockedTrip(tx, id);

  await checkReach(member, trip.branchId);

  if (trip.driverId === member.userId) throw errors.OWN_CASH();

  if (trip.status === 'planned') throw errors.NOT_ON_ROAD();

  return trip;
};

/**
 * A trip whose driver owes no cash and no goods is settled; one that owes again is open again.
 * `by` is who took the last of it in: none when there was nothing to take.
 */
export const markSettled = async (tx: Tx, tripId: string, by: string | null) => {
  const now = await settlementOf(tx, tripId);
  const settled = now.difference === 0 && now.goodsOut === 0;

  await tx
    .update(trips)
    .set({
      settledAt: settled ? (now.settledAt ?? new Date()) : null,
      settledBy: settled ? sql`coalesce(${trips.settledBy}, ${by})` : null,
    })
    .where(eq(trips.id, tripId));

  return settlementOf(tx, tripId);
};

/** An order's goods counted back in: the finished trip they rode on may owe nothing now. */
export const settleTripsOf = async (tx: Tx, orderId: string) => {
  const rode = await tx
    .select({ id: trips.id })
    .from(tripStops)
    .innerJoin(trips, eq(trips.id, tripStops.tripId))
    .where(and(eq(tripStops.orderId, orderId), eq(trips.status, 'done')));

  await inTurn(rode, (trip) => markSettled(tx, trip.id, null));
};

const handover = writes(PERMISSIONS.creditManage, PERMISSIONS.tripManage)
  .route({
    summary:
      'Count in cash a trip’s driver hands over: never more than they owe, never by the driver. Sent again with the same clientKey, it counts once',
  })
  .errors(settleErrors)
  .input(
    z.object({
      id: z.string(),
      amount: z.number().int().positive(),
      note: z.string().trim().max(2000).default(''),
      clientKey: z.string().trim().min(1).max(100).optional(),
    }),
  )
  .output(Settlement)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await takenIn(tx, member, input.id, errors);

    const [before] = input.clientKey
      ? await tx
          .select({ id: tripHandovers.id })
          .from(tripHandovers)
          .where(
            and(
              eq(tripHandovers.createdBy, member.userId),
              eq(tripHandovers.clientKey, input.clientKey),
            ),
          )
      : [];

    if (before) return settlementOf(tx, input.id);

    const owed = (await settlementOf(tx, input.id)).difference;

    if (input.amount > owed)
      throw new ORPCError('OVER', { ...settleErrors.OVER, message: `The driver owes ${owed}` });

    await tx.insert(tripHandovers).values({
      orgId: member.orgId,
      tripId: input.id,
      kind: 'cash',
      amount: input.amount,
      note: input.note,
      clientKey: input.clientKey ?? null,
      createdBy: member.userId,
    });

    return markSettled(tx, input.id, member.userId);
  });

const writeOff = writes(PERMISSIONS.creditManage)
  .route({
    summary:
      'Write off what a trip’s driver could not hand over, saying why: who keeps credit decides',
  })
  .errors(settleErrors)
  .input(
    z.object({
      id: z.string(),
      amount: z.number().int().positive(),
      note: z.string().trim().min(1).max(2000),
    }),
  )
  .output(Settlement)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await takenIn(tx, member, input.id, errors);

    const owed = (await settlementOf(tx, input.id)).difference;

    if (input.amount > owed)
      throw new ORPCError('OVER', { ...settleErrors.OVER, message: `The driver owes ${owed}` });

    await tx.insert(tripHandovers).values({
      orgId: member.orgId,
      tripId: input.id,
      kind: 'writeoff',
      amount: input.amount,
      note: input.note,
      createdBy: member.userId,
    });

    return markSettled(tx, input.id, member.userId);
  });

export const settleProcedures = { settlement, handover, writeOff };
