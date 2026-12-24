import { ORPCError } from '@orpc/server';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { db, type Tx } from '#/db/client.ts';
import { covers, orderLogs, orders, poses } from '#/db/schema.ts';
import { oneSetUp } from './connect.ts';
import { forgetPos } from './stored.ts';

/** Refuses while the device has something of the POS that erxes doesn't: it would go with the POS. */
const checkAllSent = async (tx: Tx, posId: string) => {
  const unsent = and(eq(orders.posId, posId), ne(orders.syncState, 'synced'));
  const sales = await tx.$count(orders, and(unsent, isNotNull(orders.paidAt)));
  const unpaid = await tx.$count(orders, and(unsent, isNull(orders.paidAt)));

  const cashUps = await tx.$count(
    covers,
    and(eq(covers.posId, posId), ne(covers.syncState, 'synced')),
  );

  if (!sales && !unpaid && !cashUps) return;

  const left = [
    sales ? `${sales} борлуулалт` : '',
    cashUps ? `${cashUps} хаалт` : '',
    unpaid ? `${unpaid} төлөгдөөгүй захиалга` : '',
  ].filter(Boolean);

  throw new ORPCError('CONFLICT', {
    message: `Энэ кассын ${left.join(', ')} erxes рүү илгээгдээгүй байна: эхлээд илгээх, дуусгах эсвэл устгана уу`,
  });
};

/** Whether anyone has worked at the POS on this device: an order, a cash-up, or a trace of one. */
const wasUsed = async (tx: Tx, posId: string) =>
  (await tx.$count(orders, eq(orders.posId, posId))) > 0 ||
  (await tx.$count(covers, eq(covers.posId, posId))) > 0 ||
  (await tx.$count(orderLogs, eq(orderLogs.posId, posId))) > 0;

/**
 * Takes a POS off the device with all the device keeps of it. One that sold here is its admin's to
 * take off: its orders, cash-ups and change logs here go too, which a cashier must not be able to do.
 */
export const removePos = (posId: string, isAdmin: () => Promise<boolean>) =>
  oneSetUp(async () => {
    const admin = await isAdmin();

    await db.transaction(async (tx) => {
      const [pos] = await tx.select({ id: poses.id }).from(poses).where(eq(poses.id, posId));

      if (!pos) throw new ORPCError('NOT_FOUND', { message: 'Энэ төхөөрөмжид ийм касс алга' });

      await checkAllSent(tx, posId);

      if (!admin && (await wasUsed(tx, posId))) {
        throw new ORPCError('FORBIDDEN', {
          message:
            'Энэ төхөөрөмж уг кассаар ажиллаж байсан: кассыг хасах бол админ нь эхлээд нэвтэрнэ үү',
        });
      }

      await tx.delete(poses).where(eq(poses.id, posId));
    });

    forgetPos(posId);

    return { id: posId };
  });
