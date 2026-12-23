import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { inTurn } from '#/db/client.ts';
import { orderLines, tripStops } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { orderErrors } from './orders.ts';
import { lockedOrder, orderWithLines } from './rows.ts';
import { OrderWithLines } from './schemas.ts';
import { moveTo } from './steps.ts';

const receiveErrors = {
  ...orderErrors,
  NOT_A_TRANSFER: { status: 409, message: 'Only a transfer is received at a place' },
  TOO_MANY: { status: 400, message: 'A line comes in at most as much as left' },
};

/**
 * A transfer arrives where it went: what the destination counted comes in, in the lots the goods
 * left in, and is free for sale from now; what fell short was lost on the way. Until then the
 * goods are on their way and nobody there sells them.
 */
const receive = writes(PERMISSIONS.stockManage, PERMISSIONS.orderAccept, PERMISSIONS.pickWork)
  .route({
    summary:
      'Receive a transfer at its destination: what was counted comes in, in the lots it left in; a line left out came in whole, less is lost on the way',
  })
  .errors(receiveErrors)
  .input(
    z.object({
      id: z.string(),
      lines: z
        .array(z.object({ lineId: z.string(), quantity: z.number().min(0).multipleOf(0.001) }))
        .max(500)
        .default([]),
    }),
  )
  .output(OrderWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const locked = await lockedOrder(tx, input.id);

    if (locked.kind !== 'transfer') throw errors.NOT_A_TRANSFER();

    await checkReach(member, locked.toBranchId);

    if (locked.status !== 'shipped') throw errors.WRONG_STATUS();

    const order = await orderWithLines(tx, input.id);
    const counted = new Map(input.lines.map((line) => [line.lineId, line.quantity]));

    await inTurn(order.lines, async (line) => {
      const quantity = counted.get(line.id) ?? line.quantity;

      if (quantity > line.quantity) throw errors.TOO_MANY();

      await tx
        .update(orderLines)
        .set({ receivedQuantity: quantity })
        .where(eq(orderLines.id, line.id));
    });

    const now = new Date();

    await tx
      .update(tripStops)
      .set({ deliveredAt: now, collected: 0 })
      .where(
        and(
          eq(tripStops.orderId, input.id),
          isNull(tripStops.deliveredAt),
          isNull(tripStops.failedAt),
        ),
      );

    return moveTo(tx, member.orgId, { id: input.id, from: 'shipped' }, 'delivered', {
      deliveredAt: now,
      deliveredBy: member.userId,
    });
  });

export const receiveProcedures = { receive };
