import { randomInt } from 'node:crypto';
import { and, desc, eq, like, sql } from 'drizzle-orm';
import type { ClientConfig } from '@retail/api/pos-client';
import type { Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';

const today = (now: Date) =>
  `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;

/**
 * The next order number of the day: `20261122_0001`, or `20261122_A.0001` with the POS's begin
 * number. With `maxSkipNumber` it skips up to that many, so a day's count isn't plain to read.
 */
export const nextNumber = async (tx: Tx, posId: string, pos: ClientConfig['pos'], now: Date) => {
  const prefix = `${today(now)}_${pos.beginNumber ? `${pos.beginNumber}.` : ''}`;

  const [latest] = await tx
    .select({ number: orders.number })
    .from(orders)
    .where(and(eq(orders.posId, posId), like(orders.number, `${prefix}%`)))
    .orderBy(desc(sql`length(${orders.number})`), desc(orders.number))
    .limit(1);

  const last = latest ? Number.parseInt(latest.number.slice(prefix.length), 10) || 0 : 0;
  const skip = pos.maxSkipNumber && pos.maxSkipNumber > 1 ? randomInt(1, pos.maxSkipNumber + 1) : 1;

  return `${prefix}${String(last + skip).padStart(4, '0')}`;
};
