import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, LOCAL_ZONE, startOfDay } from '#/days.ts';
import {
  creditMoves,
  FAIL_REASONS,
  orders,
  tripStops,
  trips,
  vehicles,
  zones,
} from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { nextDelivery } from './delivery.ts';
import { checkReachOf, orderErrors } from './orders.ts';
import { lockedOrder, orderWithLines } from './rows.ts';
import { OrderWithLines } from './schemas.ts';

const Attempt = z.object({
  stopId: z.string(),
  tripId: z.string(),
  tripNumber: z.string(),
  plate: z.string(),
  driverId: z.string().nullable(),
  date: z.string(),
  deliveredAt: z.date().nullable(),
  failedAt: z.date().nullable(),
  failReason: z.enum(FAIL_REASONS).nullable(),
  failNote: z.string(),
  backAt: z.date().nullable(),
  backBy: z.string().nullable(),
});

const attempts = reads(PERMISSIONS.orderView, PERMISSIONS.tripManage)
  .route({
    method: 'GET',
    summary:
      'The trips an order went out on and how each went, with the next day its zone delivers: what a manager puts a failed delivery off to',
  })
  .input(z.object({ id: z.string() }))
  .output(z.object({ items: z.array(Attempt), suggestedDate: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const order = await orderWithLines(tx, input.id);

    await checkReachOf(member, order);

    const items = await tx
      .select({
        stopId: tripStops.id,
        tripId: trips.id,
        tripNumber: trips.number,
        plate: vehicles.plate,
        driverId: trips.driverId,
        date: trips.date,
        deliveredAt: tripStops.deliveredAt,
        failedAt: tripStops.failedAt,
        failReason: tripStops.failReason,
        failNote: tripStops.failNote,
        backAt: tripStops.backAt,
        backBy: tripStops.backBy,
      })
      .from(tripStops)
      .innerJoin(trips, eq(trips.id, tripStops.tripId))
      .innerJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .where(eq(tripStops.orderId, input.id))
      .orderBy(asc(tripStops.createdAt));

    const [zone] = order.zoneId
      ? await tx
          .select({ deliveryDays: zones.deliveryDays })
          .from(zones)
          .where(eq(zones.id, order.zoneId))
      : [];

    return { items, suggestedDate: nextDelivery(zone?.deliveryDays ?? []).nextDeliveryDate };
  });

const redeliverErrors = {
  ...orderErrors,
  NOT_FAILED: { status: 409, message: 'Only an order whose delivery failed is put off' },
};

const reschedule = writes(PERMISSIONS.orderAccept, PERMISSIONS.tripManage)
  .route({
    summary:
      'Put a failed delivery off to another day: the order stays billed once and waits for a trip. Cash on delivery falls due with the new day; a fee is 0 unless who keeps credit charges what the contract says',
  })
  .errors(redeliverErrors)
  .input(
    z.object({
      id: z.string(),
      deliveryDate: z.iso.date(),
      fee: z.number().int().min(0).default(0),
      note: z.string().trim().max(2000).default(''),
    }),
  )
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const locked = await lockedOrder(tx, input.id);

    await checkReach(member, locked.branchId);

    const [last] = await tx
      .select({ failedAt: tripStops.failedAt })
      .from(tripStops)
      .where(eq(tripStops.orderId, input.id))
      .orderBy(desc(tripStops.createdAt))
      .limit(1);

    if (locked.status !== 'shipped' || !last?.failedAt) throw errors.NOT_FAILED();

    if (input.fee > 0 && !member.can(PERMISSIONS.creditManage))
      throw new ORPCError('FORBIDDEN', { message: 'Who keeps credit charges a redelivery fee' });

    const order = await orderWithLines(tx, input.id);
    const dueAt = startOfDay(addDays(input.deliveryDate, 1), LOCAL_ZONE);

    if (order.payment === 'cod')
      await tx
        .update(creditMoves)
        .set({ dueAt })
        .where(and(eq(creditMoves.orderId, input.id), eq(creditMoves.reason, 'charge')));

    if (input.fee > 0) {
      if (!order.companyId)
        throw new ORPCError('BAD_REQUEST', { message: 'A fee goes on a shop’s credit' });

      await tx.insert(creditMoves).values({
        orgId: member.orgId,
        companyId: order.companyId,
        reason: 'adjustment',
        amount: input.fee,
        dueAt,
        note: `${order.number}: ${input.note || 'redelivery'}`,
        createdBy: member.userId,
      });
    }

    await tx
      .update(orders)
      .set({ deliveryDate: input.deliveryDate })
      .where(eq(orders.id, input.id));

    return orderWithLines(tx, input.id);
  });

export const redeliverProcedures = { attempts, reschedule };
