import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { orders, pickLines, pickLists } from '#/db/schema.ts';
import { publishEvent } from '#/events.ts';
import { setQuantities } from '#/modules/selling/cuts.ts';
import { orderWithLines } from '#/modules/selling/rows.ts';
import { syncOrder } from '#/modules/selling/sync.ts';
import { writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkWorks, PickListWithLines, pickListWithLines } from './lists.ts';

const pickErrors = {
  DONE: { status: 409, message: 'This pick list is done' },
  NOT_PICKED: { status: 409, message: 'Pick every line, even as 0, before finishing' },
  NOT_DONE: { status: 409, message: 'Only a finished pick list is opened again' },
  LEFT: {
    status: 409,
    message: 'The order has left the warehouse: its goods come back on a return',
  },
};

const Id = z.object({ id: z.string() });

/** The list, locked; a keeper works only at the gates they keep. */
const lockedList = async (
  tx: Tx,
  member: Pick<PluginMember, 'orgId' | 'userId' | 'can'>,
  id: string,
) => {
  const [list] = await tx
    .select({
      status: pickLists.status,
      orderId: pickLists.orderId,
      pickerId: pickLists.pickerId,
      startedAt: pickLists.startedAt,
      orderStatus: orders.status,
    })
    .from(pickLists)
    .innerJoin(orders, eq(orders.id, pickLists.orderId))
    .where(eq(pickLists.id, id))
    .for('update');

  if (!list) throw new ORPCError('NOT_FOUND', { message: 'No such pick list' });

  await checkWorks(tx, member, id);

  return list;
};

/** A list still to pick, locked. */
const workable = async (...asked: Parameters<typeof lockedList>) => {
  const list = await lockedList(...asked);

  if (list.status === 'done' || list.orderStatus !== 'accepted')
    throw new ORPCError('DONE', pickErrors.DONE);

  return list;
};

const started = (list: { pickerId: string | null; startedAt: Date | null }, userId: string) => ({
  status: 'picking' as const,
  pickerId: list.pickerId ?? userId,
  startedAt: list.startedAt ?? new Date(),
});

const start = writes(PERMISSIONS.pickWork, PERMISSIONS.orderAccept)
  .route({ summary: 'Start picking a list' })
  .errors(pickErrors)
  .input(Id)
  .output(PickListWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    const list = await workable(tx, member, input.id);

    await tx.update(pickLists).set(started(list, member.userId)).where(eq(pickLists.id, input.id));

    return pickListWithLines(tx, input.id);
  });

const pick = writes(PERMISSIONS.pickWork, PERMISSIONS.orderAccept)
  .route({ summary: 'Say how much of a line was picked, from 0 to what it asks' })
  .errors(pickErrors)
  .input(Id.extend({ lineId: z.string(), pickedQuantity: z.number().min(0).multipleOf(0.001) }))
  .output(PickListWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    const list = await workable(tx, member, input.id);

    const [line] = await tx
      .select({ quantity: pickLines.quantity })
      .from(pickLines)
      .where(and(eq(pickLines.id, input.lineId), eq(pickLines.pickListId, input.id)));

    if (!line) throw new ORPCError('NOT_FOUND', { message: 'No such line on this list' });

    if (input.pickedQuantity > line.quantity)
      throw new ORPCError('BAD_REQUEST', { message: 'A line is picked up to what it asks' });

    await tx
      .update(pickLines)
      .set({ pickedQuantity: input.pickedQuantity })
      .where(eq(pickLines.id, input.lineId));
    await tx.update(pickLists).set(started(list, member.userId)).where(eq(pickLists.id, input.id));

    return pickListWithLines(tx, input.id);
  });

/**
 * The order at what its list picked: a short line cuts it, one picked in full after the list was
 * opened again brings it back. A cut tells the shop and who took the order.
 */
const keepPicked = async (tx: Tx, member: PluginMember, listId: string, orderId: string) => {
  const picked = (await pickListWithLines(tx, listId)).lines;
  const short = picked.filter((line) => (line.pickedQuantity ?? 0) < line.quantity);
  const order = await orderWithLines(tx, orderId);
  const ordered = new Map(order.lines.map((line) => [line.id, line.quantity]));

  const changed = picked
    .map((line) => ({ lineId: line.orderLineId, quantity: line.pickedQuantity ?? 0 }))
    .filter((line) => ordered.get(line.lineId) !== line.quantity);

  if (changed.length === 0) return order;

  await setQuantities(tx, order, changed);

  const cut = await orderWithLines(tx, orderId);

  if (short.length === 0) return cut;

  await publishEvent(tx, member.orgId, {
    type: 'retail.order.cut',
    summary: `Order ${cut.number}: ${short.length} line(s) cut at picking`,
    payload: {
      orderId,
      number: cut.number,
      companyId: cut.companyId,
      pickListId: listId,
      linesCut: short.length,
      total: cut.total,
    },
    subjectType: cut.companyId ? 'company' : null,
    subjectId: cut.companyId,
    entityType: 'retail.order',
    entityId: orderId,
    notify: cut.createdBy.includes(':')
      ? null
      : { userIds: [cut.createdBy], title: `Order ${cut.number} was cut at picking` },
    dedupeKey: `${listId}:cut:${cut.updatedAt.getTime()}`,
    actorUserId: member.userId,
  });

  return cut;
};

const finish = writes(PERMISSIONS.pickWork, PERMISSIONS.orderAccept)
  .route({
    summary:
      'Finish a pick list with the packages packed; a short line cuts the order to what was picked',
  })
  .errors(pickErrors)
  .input(Id.extend({ packages: z.number().int().min(0).max(10_000) }))
  .output(PickListWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const list = await workable(tx, member, input.id);

    const unpicked = (await pickListWithLines(tx, input.id)).lines.some(
      (line) => line.pickedQuantity === null,
    );

    if (unpicked) throw errors.NOT_PICKED();

    await tx
      .update(pickLists)
      .set({
        ...started(list, member.userId),
        status: 'done',
        doneAt: new Date(),
        packages: input.packages,
      })
      .where(eq(pickLists.id, input.id));

    const order = await keepPicked(tx, member, input.id, list.orderId);

    const open = await tx
      .select({ id: pickLists.id })
      .from(pickLists)
      .where(and(eq(pickLists.orderId, list.orderId), ne(pickLists.status, 'done')));

    if (open.length === 0)
      await tx.update(orders).set({ readyAt: new Date() }).where(eq(orders.id, list.orderId));

    await syncOrder(tx, member.orgId, order, 'accepted');

    return pickListWithLines(tx, input.id);
  });

const reopen = writes(PERMISSIONS.pickWork, PERMISSIONS.orderAccept)
  .route({
    summary:
      'Open a finished pick list again, to set right what was picked while the order is still in the warehouse; the order is not ready until it is finished once more',
  })
  .errors(pickErrors)
  .input(Id)
  .output(PickListWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const list = await lockedList(tx, member, input.id);

    if (list.orderStatus !== 'accepted') throw errors.LEFT();

    if (list.status !== 'done') throw errors.NOT_DONE();

    await tx
      .update(pickLists)
      .set({ status: 'picking', doneAt: null })
      .where(eq(pickLists.id, input.id));
    await tx.update(orders).set({ readyAt: null }).where(eq(orders.id, list.orderId));

    return pickListWithLines(tx, input.id);
  });

export const pickingProcedures = { start, pick, finish, reopen };
