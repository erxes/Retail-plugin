import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { remainders } from '#/db/schema.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { refetchRemainders, stockOf } from './remainders.ts';

const RemainderRow = createSelectSchema(remainders).omit({ posId: true });

/** The POS's free stock: what the hub keeps less what open orders hold, but the one open here. */
const list = tillProcedure
  .input(z.object({ orderId: z.string().min(1).optional() }).optional())
  .output(z.array(RemainderRow))
  .handler(async ({ input, context: { till } }) =>
    [...(await stockOf(till.posId, input?.orderId)).values()].map(
      ({ posId: _posId, ...row }) => row,
    ),
  );

/** Fetches the store's stock from retail again. */
const refetch = tillProcedure
  .output(z.object({ count: z.int().min(0), fetchedAt: z.date() }))
  .handler(({ context: { till } }) => refetchRemainders(till));

export const remainderProcedures = { list, refetch };
