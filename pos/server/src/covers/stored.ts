import { ORPCError } from '@orpc/server';
import { CoverDetail } from '@retail/api/pos-client';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { covers } from '#/db/schema.ts';
import type { Till } from '#/orders/save.ts';
import { BANK_CARD_TYPES } from './shapes.ts';

export const isAdmin = (till: Till) => till.config.pos.adminIds.includes(till.userId);

/** What the cashier asked can't be done, said in their words. */
export const refused = (message: string) => new ORPCError('BAD_REQUEST', { message });

/** A cash-up the cashier may see: their own, or any for an admin. */
export const coverOf = async (tx: Tx, till: Till, id: string) => {
  const [cover] = await tx
    .select()
    .from(covers)
    .where(
      and(
        eq(covers.posId, till.posId),
        eq(covers.id, id),
        isAdmin(till) ? undefined : eq(covers.userId, till.userId),
      ),
    );

  if (!cover) throw new ORPCError('NOT_FOUND', { message: 'Хаалт олдсонгүй' });

  // One an older hub kept reads with what its parts have since gained.
  return { ...cover, details: z.array(CoverDetail).parse(cover.details) };
};

/** One still open to change: a confirmed cash-up is the record erxes has. */
export const editableCover = async (tx: Tx, till: Till, id: string) => {
  const cover = await coverOf(tx, till, id);

  if (cover.status === 'confirm') {
    throw new ORPCError('CONFLICT', { message: 'Баталгаажсан хаалтыг засахгүй' });
  }

  return cover;
};

/** The payment types a cash-up counts though nothing was sold: cash and the POS's own. */
export const countedTypes = ({ config }: Till) => [
  'cash',
  ...config.pos.paymentTypes.map((one) => one.type),
];

/** The banks whose terminals settle at this POS's cash-ups: the card types it takes. */
export const settlingBanks = (till: Till) =>
  BANK_CARD_TYPES.filter((bank) => countedTypes(till).includes(bank));

/**
 * Whether a part says anything: an amount, a count, a terminal's settlement, or a bank's card
 * type the POS takes, which must settle even on a day without sales.
 */
export const meaningful =
  (till: Till) =>
  (detail: CoverDetail): boolean =>
    detail.expected !== 0 ||
    detail.counted !== 0 ||
    detail.terminalResults.length > 0 ||
    settlingBanks(till).some((bank) => bank === detail.paidType);
