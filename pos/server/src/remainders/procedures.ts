import { z } from 'zod';
import { db } from '#/db/client.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { refetchRemainders, stockOf } from './remainders.ts';

/** The store's free stock: a product not among `items` has none. */
const Stock = z.object({
  /** When the hub fetched it; null while it has never had it. */
  fetchedAt: z.date().nullable(),
  items: z.array(z.object({ productId: z.string(), remainder: z.number() })),
});

/** The POS's free stock: what the hub keeps less what open orders hold, but the one open here. */
const list = tillProcedure
  .input(z.object({ orderId: z.string().min(1).optional() }).optional())
  .output(Stock)
  .handler(async ({ input, context: { till } }) => {
    const { fetchedAt, byProduct } = await stockOf(db, till.posId, {
      exceptOrderId: input?.orderId,
    });

    return {
      fetchedAt,
      items: [...byProduct].map(([productId, remainder]) => ({ productId, remainder })),
    };
  });

/** Fetches the store's stock from retail again. */
const refetch = tillProcedure
  .output(z.object({ count: z.int().min(0), fetchedAt: z.date() }))
  .handler(({ context: { till } }) => refetchRemainders(till));

export const remainderProcedures = { list, refetch };
