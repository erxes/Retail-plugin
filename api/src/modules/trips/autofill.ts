import { and, asc, eq, inArray, notExists } from 'drizzle-orm';
import { z } from 'zod';
import { inTurn, type Tx } from '#/db/client.ts';
import { orders, tripStops, trips, vehicles, zones } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { appendStops } from './plan.ts';
import { orderWeight, Trip, tripRows } from './rows.ts';
import { lockTrips } from './stops.ts';
import { openTrip } from './trips.ts';

const GRAMS_PER_KG = 1000;

const Input = z.object({
  branchId: z.string().trim().min(1).max(100),
  date: z.iso.date(),
  zoneId: z.string().trim().min(1).max(100).optional(),
});

type Input = z.infer<typeof Input>;

interface Candidate {
  id: string;
  zoneId: string | null;
  weight: number;
}

interface Vehicle {
  id: string;
  capacityKg: number;
}

/** A trip being filled: one already planned, or one to open on a free vehicle. */
interface Bin {
  tripId: string | null;
  vehicleId: string;
  zoneId: string | null;
  room: number;
  orderIds: string[];
}

/** The accepted orders for the day not on a trip, locked so none is cancelled meanwhile. */
const candidatesOf = (tx: Tx, input: Input) =>
  tx
    .select({ id: orders.id, zoneId: orders.zoneId, weight: orderWeight(orders.id) })
    .from(orders)
    .where(
      and(
        eq(orders.status, 'accepted'),
        eq(orders.branchId, input.branchId),
        eq(orders.deliveryDate, input.date),
        input.zoneId ? eq(orders.zoneId, input.zoneId) : undefined,
        notExists(
          tx.select({ id: tripStops.id }).from(tripStops).where(eq(tripStops.orderId, orders.id)),
        ),
      ),
    )
    .orderBy(asc(orders.createdAt), asc(orders.id))
    .for('update');

/** The warehouse's active vehicles with no trip that day. */
const freeVehiclesOf = (tx: Tx, input: Input) =>
  tx
    .select({ id: vehicles.id, capacityKg: vehicles.capacityKg })
    .from(vehicles)
    .where(
      and(
        eq(vehicles.active, true),
        eq(vehicles.branchId, input.branchId),
        notExists(
          tx
            .select({ id: trips.id })
            .from(trips)
            .where(and(eq(trips.vehicleId, vehicles.id), eq(trips.date, input.date))),
        ),
      ),
    )
    .orderBy(asc(vehicles.plate));

const byWeight = <T extends { weight: number }>(rows: T[]) =>
  rows.toSorted((a, b) => b.weight - a.weight);

/**
 * A free vehicle the order fits on: the zone's own first, then one no other zone with orders
 * that day calls its own, the biggest first.
 */
const vehicleFor = (free: Vehicle[], weight: number, own: string | null, claimed: Set<string>) => {
  const fitting = free
    .filter((vehicle) => vehicle.capacityKg * GRAMS_PER_KG >= weight)
    .toSorted(
      (a, b) =>
        Number(b.id === own) - Number(a.id === own) ||
        Number(claimed.has(a.id)) - Number(claimed.has(b.id)) ||
        b.capacityKg - a.capacityKg,
    );

  return fitting[0];
};

/**
 * Greedy, no route optimiser: the zones biggest first, each zone's orders biggest first, each
 * into the zone's trip with the most room that still fits it, or onto a free vehicle.
 */
const fill = (
  candidates: Candidate[],
  planned: Bin[],
  freeVehicles: Vehicle[],
  ownOf: Map<string, string>,
) => {
  const bins = planned.map((bin) => ({ ...bin, orderIds: [...bin.orderIds] }));
  const free = [...freeVehicles];

  const groups = [...Map.groupBy(candidates, (order) => order.zoneId).entries()]
    .map(([zoneId, rows]) => ({
      zoneId,
      rows,
      weight: rows.reduce((sum, row) => sum + row.weight, 0),
    }))
    .toSorted((a, b) => b.weight - a.weight);

  const ownOfZone = (zoneId: string | null) => (zoneId ? (ownOf.get(zoneId) ?? null) : null);

  const open = (zoneId: string | null, weight: number) => {
    const claimed = new Set(
      groups.flatMap((other) => (other.zoneId !== zoneId ? [ownOfZone(other.zoneId) ?? ''] : [])),
    );

    const vehicle = vehicleFor(free, weight, ownOfZone(zoneId), claimed);

    if (!vehicle) return undefined;

    free.splice(free.indexOf(vehicle), 1);

    const bin: Bin = {
      tripId: null,
      vehicleId: vehicle.id,
      zoneId,
      room: vehicle.capacityKg * GRAMS_PER_KG,
      orderIds: [],
    };

    bins.push(bin);

    return bin;
  };

  for (const group of groups) {
    for (const order of byWeight(group.rows)) {
      const [roomiest] = bins
        .filter((bin) => bin.zoneId === group.zoneId && bin.room >= order.weight)
        .toSorted((a, b) => b.room - a.room);

      const bin = roomiest ?? open(group.zoneId, order.weight);

      if (bin) {
        bin.room -= order.weight;
        bin.orderIds.push(order.id);
      }
    }
  }

  return bins.filter((bin) => bin.orderIds.length > 0);
};

const plannedBins = async (tx: Tx, input: Input) =>
  (
    await tripRows(tx).where(
      and(
        eq(trips.branchId, input.branchId),
        eq(trips.date, input.date),
        eq(trips.status, 'planned'),
        input.zoneId ? eq(trips.zoneId, input.zoneId) : undefined,
      ),
    )
  ).map((trip) => ({
    tripId: trip.id,
    vehicleId: trip.vehicleId,
    zoneId: trip.zoneId,
    room: trip.capacityKg * GRAMS_PER_KG - trip.loadGrams,
    orderIds: [],
  }));

const ownVehicles = async (tx: Tx, candidates: Candidate[]) => {
  const zoneIds = [...new Set(candidates.flatMap((order) => (order.zoneId ? [order.zoneId] : [])))];

  const rows = zoneIds.length
    ? await tx
        .select({ id: zones.id, vehicleId: zones.vehicleId })
        .from(zones)
        .where(inArray(zones.id, zoneIds))
    : [];

  return new Map(rows.flatMap((zone) => (zone.vehicleId ? [[zone.id, zone.vehicleId]] : [])));
};

const autofill = writes(PERMISSIONS.tripManage)
  .route({
    summary:
      'Fill a warehouse’s trips for a day by zone: the day’s accepted orders not on a trip go, biggest first, onto their zone’s trip with the most room, or onto a free vehicle (the zone’s own first). Answers the trips it filled',
  })
  .input(Input)
  .output(z.object({ items: z.array(Trip) }))
  .handler(async ({ input, context: { tx, member } }) => {
    await lockTrips(tx, member.orgId);

    const candidates = await candidatesOf(tx, input);

    const bins = fill(
      candidates,
      await plannedBins(tx, input),
      await freeVehiclesOf(tx, input),
      await ownVehicles(tx, candidates),
    );

    const filled = await inTurn(bins, async (bin) => {
      const tripId =
        bin.tripId ??
        (await openTrip(tx, member, {
          branchId: input.branchId,
          vehicleId: bin.vehicleId,
          zoneId: bin.zoneId,
          date: input.date,
        }));

      await appendStops(tx, member.orgId, tripId, bin.orderIds);

      return tripId;
    });

    return {
      items: filled.length
        ? await tripRows(tx).where(inArray(trips.id, filled)).orderBy(asc(trips.number))
        : [],
    };
  });

export const autofillProcedures = { autofill };
