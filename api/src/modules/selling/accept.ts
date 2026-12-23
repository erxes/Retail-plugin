import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { checkCredit } from '#/modules/credit/ledger.ts';
import { makePickLists } from '#/modules/fulfilment/lists.ts';
import { checkReach } from '#/modules/places/access.ts';
import { freeAt } from '#/modules/stock/free.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { cutLines } from './cuts.ts';
import { orderErrors } from './orders.ts';
import { lockedOrder, orderWithLines } from './rows.ts';
import { OrderWithLines } from './schemas.ts';
import { moveTo } from './steps.ts';
import { stockDocOf } from './sync.ts';

type Order = Awaited<ReturnType<typeof orderWithLines>>;

const Short = z.object({
  lineId: z.string(),
  productId: z.string(),
  quantity: z.number(),
  free: z.number(),
});

const acceptErrors = {
  ...orderErrors,
  SHORTAGE: {
    status: 409,
    message: 'Lines ask more than is free: cut or drop them',
    data: z.object({ lines: z.array(Short) }),
  },
};

/**
 * The lines that ask more of their place than is free there: its branch and department, other
 * orders' holds left out and the order's own counted back. Gates hold no stock of their own.
 */
const shortLines = async (orgId: string, order: Order) => {
  const asking = order.lines.filter((line) => line.quantity > 0);
  const groups = Map.groupBy(asking, (line) => line.productId);
  const place = { branchId: order.branchId, departmentId: order.departmentId };

  const freeOf = await freeAt(
    orgId,
    asking.map((line) => ({ ...place, productId: line.productId })),
    stockDocOf(order),
  );

  return [...groups.values()].flatMap((lines) => {
    const [first] = lines;

    if (!first) return [];

    const { free } = freeOf({ ...place, productId: first.productId });
    const asked = lines.reduce((sum, line) => sum + line.quantity, 0);

    return asked > free
      ? lines.map((line) => ({
          lineId: line.id,
          productId: line.productId,
          quantity: line.quantity,
          free,
        }))
      : [];
  });
};

const accept = writes(PERMISSIONS.orderAccept)
  .route({
    summary:
      'Accept a new order after checking what is free at its place and its credit, cutting or dropping lines (0 drops one); it gets a pick list per gate its goods are at, and one for those at none',
  })
  .errors(acceptErrors)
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

    await checkReach(member, locked.branchId);

    if (locked.status !== 'draft') throw errors.NOT_DRAFT();

    if (input.lines.length > 0) await cutLines(tx, await orderWithLines(tx, input.id), input.lines);

    const order = await orderWithLines(tx, input.id);

    if (!order.lines.some((line) => line.quantity > 0))
      throw new ORPCError('BAD_REQUEST', { message: 'Keep a line, or cancel the order' });

    const short = await shortLines(member.orgId, order);

    if (short.length > 0) throw errors.SHORTAGE({ data: { lines: short } });

    if (order.companyId && order.payment)
      await checkCredit(tx, {
        companyId: order.companyId,
        amount: order.total,
        payment: order.payment,
        at: new Date(),
      });

    await makePickLists(tx, member.orgId, order);

    return moveTo(tx, member.orgId, { id: input.id, from: 'draft' }, 'accepted', {
      acceptedAt: new Date(),
      acceptedBy: member.userId,
    });
  });

export const acceptProcedures = { accept };
