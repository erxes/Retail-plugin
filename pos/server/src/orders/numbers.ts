import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { ClientConfig } from '@retail/api/pos-client';
import type { Tx } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';

const today = (now: Date) =>
  `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;

/**
 * What the device's numbers of the day start with, before their count: the day, the POS's begin
 * number and, from its second till on, which till this is, so no two tills give one number:
 * `20261122_`, `20261122_A.`, `20261122_2.`, `20261122_A.2.`.
 */
const prefixOf = ({ pos, device }: Pick<ClientConfig, 'pos' | 'device'>, now: Date) =>
  [
    `${today(now)}_`,
    pos.beginNumber ? `${pos.beginNumber}.` : '',
    device.number > 1 ? `${device.number}.` : '',
  ].join('');

/** How far on the next number is: 1, or with `maxSkipNumber` up to that many. */
const stepOf = ({ maxSkipNumber }: ClientConfig['pos']) =>
  maxSkipNumber && maxSkipNumber > 1 ? 1 + Math.floor(Math.random() * maxSkipNumber) : 1;

/**
 * The next order number of the day: `20261122_0001`, or `20261122_A.0001` with the POS's begin
 * number. With `maxSkipNumber` it skips up to that many, so a day's count isn't plain to read.
 */
export const nextNumber = async (
  tx: Tx,
  posId: string,
  config: Pick<ClientConfig, 'pos' | 'device'>,
  now: Date,
) => {
  const prefix = prefixOf(config, now);
  const counted = sql`substr(${orders.number}, length(${prefix}) + 1)`;

  // Only digits may follow the prefix: `20261122_2.0001` is another till's, as this one was before.
  const [latest] = await tx
    .select({ count: sql<number | null>`max(cast(${counted} as integer))` })
    .from(orders)
    .where(
      and(
        eq(orders.posId, posId),
        gte(orders.number, `${prefix}0`),
        lt(orders.number, `${prefix}:`),
        sql`${counted} not glob '*[^0-9]*'`,
      ),
    );

  const next = (latest?.count ?? 0) + stepOf(config.pos);

  return `${prefix}${String(next).padStart(4, '0')}`;
};
