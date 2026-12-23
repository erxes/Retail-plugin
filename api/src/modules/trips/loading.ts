import { and, asc, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { gates, orderLines, pickLists } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lineGateId } from '#/modules/selling/rows.ts';
import { Trip, TripStop, tripWithStops } from './rows.ts';
import { mayDrive } from './trips.ts';

const LoadLine = z.object({
  orderId: z.string(),
  productId: z.string(),
  code: z.string().nullable(),
  name: z.string(),
  unit: z.string(),
  packSize: z.number().nullable(),
  quantity: z.number(),
  gateName: z.string().nullable(),
});

const LoadingList = Trip.extend({
  stops: z.array(TripStop.extend({ packages: z.number(), lines: z.array(LoadLine) })),
});

/**
 * What a trip loads, stop by stop in route order: each order's lines as picked, the gate each was
 * picked at, and the packages packed. Reading it again prints the same and changes nothing.
 */
const loadingList = reads(PERMISSIONS.tripManage, PERMISSIONS.tripDrive)
  .route({
    method: 'GET',
    summary:
      'A trip’s loading list: its vehicle and driver, then each stop in route order with its lines as picked, their gate, boxes and pieces, and its packages',
  })
  .input(z.object({ id: z.string() }))
  .output(LoadingList)
  .handler(async ({ input, context: { tx, member } }) => {
    const trip = await tripWithStops(tx, input.id);

    mayDrive(member, trip);

    if (trip.driverId !== member.userId) await checkReach(member, trip.branchId);

    const live = trip.stops.filter((stop) => stop.failedAt === null);
    const orderIds = live.map((stop) => stop.orderId);
    const gateId = lineGateId(trip.branchId);

    const lines = orderIds.length
      ? await tx
          .select({
            orderId: orderLines.orderId,
            productId: orderLines.productId,
            code: orderLines.code,
            name: orderLines.name,
            unit: orderLines.unit,
            packSize: orderLines.packSize,
            quantity: orderLines.quantity,
            gateName: sql<
              string | null
            >`(select ${gates.name} from ${gates} where ${gates.id} = ${gateId})`,
          })
          .from(orderLines)
          .where(and(inArray(orderLines.orderId, orderIds), sql`${orderLines.quantity} > 0`))
          .orderBy(asc(orderLines.orderId), asc(orderLines.position))
      : [];

    const packed = orderIds.length
      ? await tx
          .select({
            orderId: pickLists.orderId,
            packages: sql`coalesce(sum(${pickLists.packages}), 0)`.mapWith(Number),
          })
          .from(pickLists)
          .where(inArray(pickLists.orderId, orderIds))
          .groupBy(pickLists.orderId)
      : [];

    const packagesOf = new Map(packed.map((row) => [row.orderId, row.packages]));
    const linesOf = Map.groupBy(lines, (line) => line.orderId);

    return {
      ...trip,
      stops: live.map((stop) => ({
        ...stop,
        packages: packagesOf.get(stop.orderId) ?? 0,
        lines: linesOf.get(stop.orderId) ?? [],
      })),
    };
  });

export const loadingProcedures = { loadingList };
