import { eventIterator } from '@orpc/server';
import { z } from 'zod';
import { signedIn } from '#/auth/sessions.ts';
import { CodeInput, dropCoupon, useCode } from '#/codes/codes.ts';
import { db } from '#/db/client.ts';
import { changes } from './events.ts';
import { addPayment, cancel, clearPayments, settle } from './payments.ts';
import { listOrders, orderDetail, ordersWithItems } from './queries.ts';
import { likelyGiver, returnOrder } from './returns.ts';
import { previewOrder, saveOrder } from './save.ts';
import {
  AddPayment,
  CancelInput,
  OrderFilter,
  OrderId,
  OrderInput,
  OrderPreview,
  OrderRow,
  OrderWithItems,
  ReturnInput,
  Settle,
} from './shapes.ts';

/** A signed-in cashier's till: `context.till` is who sells, where, with which config. */
export const tillProcedure = signedIn.use(({ context, next }) =>
  next({
    context: {
      till: {
        posId: context.pos.id,
        retailUrl: context.pos.retailUrl,
        token: context.pos.token,
        config: context.pos.config,
        userId: context.user.id,
      },
    },
  }),
);

/** Saves the till's cart: a new order, or the same one again. */
const save = tillProcedure
  .input(OrderInput)
  .output(OrderWithItems)
  .handler(({ context: { till }, input }) => saveOrder(till, input));

/** The cart priced as saving it would, with the coupon its order has. */
const preview = tillProcedure
  .input(OrderInput)
  .output(OrderPreview)
  .handler(({ context: { till }, input }) => previewOrder(till, input));

const detail = tillProcedure
  .input(OrderId)
  .output(OrderWithItems)
  .handler(({ context: { till }, input }) => orderDetail(db, till.posId, input.id));

/** A page of orders, for history. */
const list = tillProcedure
  .input(OrderFilter)
  .output(z.object({ orders: z.array(OrderRow), total: z.int().min(0) }))
  .handler(({ context: { till }, input }) => listOrders(till.posId, input));

/** A page of orders with their lines, for the kitchen screen, with how many match. */
const withItems = tillProcedure
  .input(OrderFilter)
  .output(z.object({ orders: z.array(OrderWithItems), total: z.int().min(0) }))
  .handler(({ context: { till }, input }) => ordersWithItems(till.posId, input));

/** Changes to the POS's orders as they happen, for every device to refetch what it shows. */
const watch = tillProcedure
  .output(
    eventIterator(
      z.object({ seq: z.number(), orderId: z.string(), kind: z.enum(['order', 'item']) }),
    ),
  )
  .handler(async function* ({ context: { till }, signal }) {
    for await (const change of changes.subscribe('change', { signal })) {
      if (change.posId === till.posId) {
        yield { seq: change.seq, orderId: change.orderId, kind: change.kind };
      }
    }
  });

export const orderProcedures = {
  save,
  preview,
  detail,
  list,
  withItems,
  watch,
  addPayment: tillProcedure
    .input(AddPayment)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => addPayment(till, input)),
  clearPayments: tillProcedure
    .input(OrderId)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => clearPayments(till, input.id)),
  /** A coupon's or a gift voucher's code, typed or scanned: retail says which, and what it does. */
  useCode: tillProcedure
    .input(CodeInput)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => useCode(till, input)),
  dropCoupon: tillProcedure
    .input(OrderId)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => dropCoupon(till, input.id)),
  settle: tillProcedure
    .input(Settle)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => settle(till, input)),
  cancel: tillProcedure
    .input(CancelInput)
    .output(OrderId)
    .handler(({ context: { till }, input }) => cancel(till, input)),
  return: tillProcedure
    .input(ReturnInput)
    .output(OrderWithItems)
    .handler(({ context: { till }, input }) => returnOrder(till, input)),
  /** Whose cash a return comes from, most likely: who the return's form starts with. */
  likelyGiver: tillProcedure
    .output(z.object({ userId: z.string() }))
    .handler(async ({ context: { till } }) => ({ userId: await likelyGiver(db, till) })),
};
