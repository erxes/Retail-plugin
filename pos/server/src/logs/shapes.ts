import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { LOG_SOURCES, orderLogs } from '#/db/schema.ts';

// What the till sends and asks about change logs, and the logs the hub answers with.

/** A field of an order or cash-up before and after a change; none: it had no value. */
const LogChange = z.object({
  field: z.string(),
  oldValue: z.unknown().optional(),
  newValue: z.unknown().optional(),
});

export type LogChange = z.infer<typeof LogChange>;

/** A change log as the hub keeps it. */
export const LogRow = createSelectSchema(orderLogs, { changes: z.array(LogChange) });

const Id = z.string().trim().min(1).max(100);

/** A cart line as a log keeps it. */
export const LogItem = z.object({
  id: Id,
  productId: Id,
  name: z.string().max(500),
  quantity: z.number(),
  unitPrice: z.number(),
  discount: z.number().default(0),
  description: z.string().max(2000).nullable().default(null),
});

export type LogItem = z.infer<typeof LogItem>;

/** Lines the cashier took off or lessened in the cart, before and after. */
export const CartLog = z.object({
  /** The till's id for the change: sending it again records nothing more. */
  id: Id,
  cartId: Id,
  orderId: Id.optional(),
  occurredAt: z.coerce.date(),
  beforeItems: z.array(LogItem).max(500),
  afterItems: z.array(LogItem).max(500),
});

export const LogFilter = z.object({
  /** Part of the order's number. */
  orderNumber: z.string().trim().max(50).optional(),
  orderId: Id.optional(),
  source: z.enum(LOG_SOURCES).optional(),
  userId: Id.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.int().min(1).default(1),
  perPage: z.int().min(1).max(200).default(50),
});
