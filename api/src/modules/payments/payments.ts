import { ORPCError } from '@orpc/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { orderPayments, orders, PAYMENT_METHODS, PAYMENT_STATUSES } from '#/db/schema.ts';
import { reachOf, withinReach } from '#/modules/places/access.ts';
import { checkReachOf } from '#/modules/selling/orders.ts';
import { lockedOrder } from '#/modules/selling/rows.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { confirmTransfer, OrderPayment, paymentColumns } from './take.ts';

/** A payment with the order it pays and whose it is. */
const ListedPayment = OrderPayment.extend({
  orderNumber: z.string(),
  companyId: z.string().nullable(),
});

const list = reads(PERMISSIONS.orderView, PERMISSIONS.creditView)
  .route({
    method: 'GET',
    summary:
      'List how delivered orders were paid: cash, transfers, points and credit, the newest first; `pending` transfers wait to be seen in the account',
  })
  .input(
    z.object({
      orderId: z.string().optional(),
      companyId: z.string().optional(),
      tripId: z.string().optional(),
      method: z.enum(PAYMENT_METHODS).optional(),
      status: z.enum(PAYMENT_STATUSES).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(ListedPayment) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const reach = await reachOf(member);

    return {
      items: await tx
        .select({
          ...paymentColumns,
          orderNumber: orders.number,
          companyId: orders.companyId,
        })
        .from(orderPayments)
        .innerJoin(orders, eq(orders.id, orderPayments.orderId))
        .where(
          and(
            input.orderId ? eq(orderPayments.orderId, input.orderId) : undefined,
            input.companyId ? eq(orders.companyId, input.companyId) : undefined,
            input.tripId ? eq(orderPayments.tripId, input.tripId) : undefined,
            input.method ? eq(orderPayments.method, input.method) : undefined,
            input.status ? eq(orderPayments.status, input.status) : undefined,
            withinReach(reach, orders.branchId),
          ),
        )
        .orderBy(desc(orderPayments.createdAt))
        .limit(input.limit),
    };
  });

const confirm = writes(PERMISSIONS.creditManage)
  .route({
    summary:
      'Match a pending transfer to the account by its bank transaction: it pays the shop’s debt back then, once; one transaction pays one payment',
  })
  .input(z.object({ id: z.string(), reference: z.string().trim().min(1).max(100) }))
  .output(OrderPayment)
  .handler(async ({ input, context: { tx, member } }) => {
    const [line] = await tx
      .select({ orderId: orderPayments.orderId })
      .from(orderPayments)
      .where(eq(orderPayments.id, input.id));

    if (line) await checkReachOf(member, await lockedOrder(tx, line.orderId));

    return confirmTransfer(tx, member, { ...input, at: new Date() });
  });

const reject = writes(PERMISSIONS.creditManage)
  .route({
    summary:
      'Say a pending transfer never came in to the account: the shop still owes what it was for',
  })
  .errors({
    NOT_PENDING: { status: 409, message: 'Only a transfer waiting to be matched is turned down' },
  })
  .input(z.object({ id: z.string() }))
  .output(OrderPayment)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const [line] = await tx
      .select(paymentColumns)
      .from(orderPayments)
      .where(eq(orderPayments.id, input.id))
      .for('update');

    if (!line) throw new ORPCError('NOT_FOUND', { message: 'No such payment' });

    await checkReachOf(member, await lockedOrder(tx, line.orderId));

    if (line.method !== 'transfer' || line.status !== 'pending') throw errors.NOT_PENDING();

    await tx
      .update(orders)
      .set({ mobileAmount: sql`greatest(0, ${orders.mobileAmount} - ${line.amount})` })
      .where(eq(orders.id, line.orderId));

    const [rejected] = await tx
      .update(orderPayments)
      .set({ status: 'rejected', confirmedBy: member.userId, confirmedAt: new Date() })
      .where(eq(orderPayments.id, input.id))
      .returning(paymentColumns);

    if (!rejected) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return rejected;
  });

export const paymentProcedures = { list, confirm, reject };
