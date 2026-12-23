import { and, asc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { dayIn, localDay, LOCAL_ZONE } from '#/days.ts';
import { gates, orders, pickLines, pickLists, TRIP_OPEN, tripStops, trips } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { gatesOf } from '#/modules/places/gateRows.ts';
import { placeOf } from '#/modules/places/places.ts';
import { ORDER_STEP, type ORDER_STEPS } from '#/modules/selling/rows.ts';
import { tripRows } from '#/modules/trips/rows.ts';
import { settlementOf } from '#/modules/trips/settle.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { Alert, handovers, overdue, overloads, shortages, transfersWaiting } from './alerts.ts';

const BoardGate = z.object({
  /** Null is the general list: goods at no gate, or all of a warehouse without gates. */
  gateId: z.string().nullable(),
  name: z.string().nullable(),
  keeperId: z.string().nullable(),
  total: z.number(),
  done: z.number(),
  /** Lines of accepted orders the gate has not picked yet. */
  linesLeft: z.number(),
});

const BoardTrip = z.object({
  tripId: z.string(),
  number: z.string(),
  plate: z.string(),
  driverId: z.string().nullable(),
  status: z.string(),
  date: z.string(),
  stops: z.number(),
  ready: z.number(),
  /** The gates still picking this trip's orders, and how many lines each has left. */
  waitingOn: z.array(z.object({ name: z.string().nullable(), lines: z.number() })),
  cashExpected: z.number(),
  cashHanded: z.number(),
  difference: z.number(),
  pendingTransfers: z.number(),
  goodsOut: z.number(),
  settledAt: z.date().nullable(),
});

const Board = z.object({
  /** The day shown: today where the warehouse is, unless asked for another. */
  date: z.iso.date(),
  draft: z.number(),
  accepted: z.number(),
  picking: z.number(),
  ready: z.number(),
  shipped: z.number(),
  delivered: z.number(),
  gates: z.array(BoardGate),
  trips: z.array(BoardTrip),
  alerts: z.array(Alert),
});

const atStep = (step: (typeof ORDER_STEPS)[number]) =>
  sql`count(*) filter (where ${ORDER_STEP} = ${step})`.mapWith(Number);

const countsOf = async (tx: Tx, branchId: string, date: string) => {
  const [row] = await tx
    .select({
      draft: atStep('draft'),
      accepted: atStep('accepted'),
      picking: atStep('picking'),
      ready: atStep('ready'),
      shipped: atStep('shipped'),
      delivered:
        sql`count(*) filter (where ${orders.status} = 'delivered' and ${localDay(orders.deliveredAt, LOCAL_ZONE)} = ${date})`.mapWith(
          Number,
        ),
    })
    .from(orders)
    .where(eq(orders.branchId, branchId));

  return row ?? { draft: 0, accepted: 0, picking: 0, ready: 0, shipped: 0, delivered: 0 };
};

const UNPICKED =
  sql`count(${pickLines.id}) filter (where ${pickLines.pickedQuantity} is null)`.mapWith(Number);

/** Each gate's lists of accepted orders, and the general list's: how many, how many done. */
const gatesProgress = async (tx: Tx, branchId: string) => {
  const rows = await tx
    .select({
      gateId: pickLists.gateId,
      total: sql`count(distinct ${pickLists.id})`.mapWith(Number),
      done: sql`count(distinct ${pickLists.id}) filter (where ${pickLists.status} = 'done')`.mapWith(
        Number,
      ),
      linesLeft: UNPICKED,
    })
    .from(pickLists)
    .innerJoin(orders, eq(orders.id, pickLists.orderId))
    .leftJoin(pickLines, eq(pickLines.pickListId, pickLists.id))
    .where(and(eq(orders.branchId, branchId), eq(orders.status, 'accepted')))
    .groupBy(pickLists.gateId);

  const kept = (await gatesOf(tx, branchId)).filter((gate) => !gate.archivedAt);
  const counts = new Map(rows.map((row) => [row.gateId, row]));
  const general = counts.get(null);

  return [
    ...kept.map((gate) => ({
      gateId: gate.id,
      name: gate.name,
      keeperId: gate.keeperId,
      total: counts.get(gate.id)?.total ?? 0,
      done: counts.get(gate.id)?.done ?? 0,
      linesLeft: counts.get(gate.id)?.linesLeft ?? 0,
    })),
    ...(general || kept.length === 0
      ? [
          {
            gateId: null,
            name: null,
            keeperId: (await placeOf(tx, branchId)).keeperId,
            total: general?.total ?? 0,
            done: general?.done ?? 0,
            linesLeft: general?.linesLeft ?? 0,
          },
        ]
      : []),
  ];
};

/** The trips of the warehouse a manager follows today: the day's, and any not yet settled. */
const tripsOf = async (tx: Tx, branchId: string, date: string) => {
  const rows = await tripRows(tx)
    .where(
      and(
        eq(trips.branchId, branchId),
        or(
          eq(trips.date, date),
          inArray(trips.status, [...TRIP_OPEN]),
          and(eq(trips.status, 'done'), isNull(trips.settledAt)),
        ),
      ),
    )
    .orderBy(asc(trips.date), asc(trips.number));

  return Promise.all(
    rows.map(async (trip) => {
      const waiting = await tx
        .select({ name: gates.name, lines: UNPICKED })
        .from(tripStops)
        .innerJoin(orders, eq(orders.id, tripStops.orderId))
        .innerJoin(pickLists, eq(pickLists.orderId, orders.id))
        .innerJoin(pickLines, eq(pickLines.pickListId, pickLists.id))
        .leftJoin(gates, eq(gates.id, pickLists.gateId))
        .where(
          and(
            eq(tripStops.tripId, trip.id),
            isNull(tripStops.failedAt),
            eq(orders.status, 'accepted'),
          ),
        )
        .groupBy(gates.name)
        .having(gt(UNPICKED, 0));

      const settled = trip.status === 'planned' ? null : await settlementOf(tx, trip.id);

      return {
        tripId: trip.id,
        number: trip.number,
        plate: trip.plate,
        driverId: trip.driverId,
        status: trip.status,
        date: trip.date,
        stops: trip.stopsCount,
        ready: trip.readyCount,
        waitingOn: waiting,
        cashExpected: settled?.expected ?? 0,
        cashHanded: settled?.handed ?? 0,
        difference: settled?.difference ?? 0,
        pendingTransfers: settled?.pendingTransfers ?? 0,
        goodsOut: settled?.goodsOut ?? 0,
        settledAt: settled?.settledAt ?? null,
      };
    }),
  );
};

const board = reads(PERMISSIONS.orderAccept, PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary:
      'A warehouse’s day: orders per step (delivered on the day), each gate’s lists, the trips and how ready they are, the cash and goods their drivers hand over, and what needs a look',
  })
  .input(z.object({ branchId: z.string(), date: z.iso.date().optional() }))
  .output(Board)
  .handler(async ({ input, context: { tx, member } }) => {
    await checkReach(member, input.branchId);

    const date = input.date ?? dayIn(new Date(), LOCAL_ZONE);
    const place = await placeOf(tx, input.branchId);
    const day = await tripsOf(tx, input.branchId, date);

    return {
      date,
      ...(await countsOf(tx, input.branchId, date)),
      gates: await gatesProgress(tx, input.branchId),
      trips: day,
      alerts: [
        ...(await shortages(tx, member.orgId, place)),
        ...(await overdue(tx, input.branchId)),
        ...(await transfersWaiting(tx, input.branchId)),
        ...(await overloads(tx, input.branchId, date)),
        ...handovers(day),
      ],
    };
  });

export const boardProcedures = { board };
