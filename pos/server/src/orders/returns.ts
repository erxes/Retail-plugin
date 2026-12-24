import { ORPCError } from '@orpc/server';
import { GIFT_VOUCHER } from '@retail/api/pos-client';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { z } from 'zod';
import { isAdmin } from '#/auth/roles.ts';
import { voucherOf } from '#/codes/voucher.ts';
import { db, type Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';
import { queueReturns } from '#/ebarimt/queue.ts';
import { sendWaiting } from '#/ebarimt/send.ts';
import { logOrder } from '#/logs/write.ts';
import { putBack } from '#/remainders/remainders.ts';
import { changed } from './payments.ts';
import { orderDetail, type OrderDetail, paidSum } from './queries.ts';
import type { Till } from './save.ts';
import type { ReturnInput } from './shapes.ts';

/** Who sells at the POS: its cashiers and admins. */
const sellersOf = ({ config: { pos } }: Till) => [...pos.cashierIds, ...pos.adminIds];

/**
 * Whose cash a return most likely comes from: an admin gives a sale back from the drawer of the
 * cashier at the till, who is the last one to have sold here.
 */
export const likelyGiver = async (tx: Tx, till: Till) => {
  const [last] = await tx
    .select({ userId: orders.userId })
    .from(orders)
    .where(
      and(
        eq(orders.posId, till.posId),
        isNotNull(orders.paidAt),
        inArray(orders.userId, sellersOf(till)),
      ),
    )
    .orderBy(desc(orders.paidAt))
    .limit(1);

  return last?.userId ?? till.userId;
};

/**
 * Returns a paid sale: what goes back to the buyer must be what they paid. An admin's to do, as
 * in the old client: a cashier who could return their own sales could hide what a cash-up counts.
 * It comes off the next cash-up of the cashier whose cash gave it back (`takingsOf`). Its issued
 * eBarimt receipts are given back at PosAPI once the return is saved.
 */
export const returnOrder = async (till: Till, input: z.infer<typeof ReturnInput>) => {
  await changed(till, input.id, (tx, order) => markReturned(tx, till, order, input));
  await sendWaiting(till, input.id);

  return orderDetail(db, till.posId, input.id);
};

const checkReturn = (
  till: Till,
  order: OrderDetail,
  { cashAmount, paidAmounts, givenBy }: z.infer<typeof ReturnInput>,
) => {
  if (!isAdmin(till.config, till.userId)) {
    throw new ORPCError('FORBIDDEN', { message: 'Захиалгыг зөвхөн админ буцаана' });
  }

  if (!order.paidAt)
    throw new ORPCError('BAD_REQUEST', { message: 'Төлөгдөөгүй захиалгыг цуцална уу' });

  if (order.status === 'return')
    throw new ORPCError('CONFLICT', { message: 'Захиалга буцаагдсан байна' });

  if (paidSum({ cashAmount, mobileAmount: 0, paidAmounts }) !== paidSum(order)) {
    throw new ORPCError('BAD_REQUEST', { message: 'Буцаах дүн төлсөн дүнтэй тэнцэх ёстой' });
  }

  const onVoucher = paidAmounts
    .filter((paid) => paid.type === GIFT_VOUCHER)
    .reduce((sum, paid) => sum + paid.amount, 0);

  if (onVoucher !== (voucherOf(order)?.amount ?? 0)) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'Ваучераар төлсөн дүн ваучертаа буцна: мөнгөөр өгөхгүй',
    });
  }

  if (givenBy && !sellersOf(till).includes(givenBy)) {
    throw new ORPCError('BAD_REQUEST', { message: 'Мөнгө өгсөн хүн энэ кассын кассчин биш байна' });
  }
};

const markReturned = async (
  tx: Tx,
  till: Till,
  order: OrderDetail,
  input: z.infer<typeof ReturnInput>,
) => {
  checkReturn(till, order, input);

  const now = new Date();
  const givenBy = input.givenBy ?? (await likelyGiver(tx, till));

  await queueReturns(tx, till, order.id);
  await putBack(tx, till.posId, order.items);
  await tx
    .update(orders)
    .set({
      status: 'return',
      returnInfo: {
        cashAmount: input.cashAmount,
        paidAmounts: input.paidAmounts,
        returnedAt: now.toISOString(),
        returnedBy: till.userId,
        givenBy,
        description: input.description,
      },
      updatedAt: now,
      syncState: 'pending',
      syncError: null,
    })
    .where(eq(orders.id, order.id));

  await logOrder(tx, {
    posId: till.posId,
    userId: till.userId,
    action: 'return',
    before: order,
    after: await orderDetail(tx, till.posId, order.id),
  });
};
