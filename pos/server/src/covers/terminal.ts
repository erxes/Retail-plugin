import { ORPCError } from '@orpc/server';
import type { CoverDetail, TerminalResult } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { db } from '#/db/client.ts';
import { covers } from '#/db/schema.ts';
import type { Till } from '#/orders/save.ts';
import type { TerminalInput } from './shapes.ts';
import { coverOf, editableCover, refused } from './stored.ts';

/** The cash-up's parts with the bank's settlements changed; the bank gets a part if it had none. */
const withResults = (
  details: CoverDetail[],
  bank: string,
  change: (results: TerminalResult[]) => TerminalResult[],
): CoverDetail[] =>
  (details.some((one) => one.paidType === bank)
    ? details
    : [
        ...details,
        { paidType: bank, expected: 0, counted: 0, paidSummary: [], terminalResults: [] },
      ]
  ).map((one) =>
    one.paidType === bank ? { ...one, terminalResults: change(one.terminalResults) } : one,
  );

/**
 * Keeps a settlement asked of a bank's terminal, in two steps as the old client did, so a
 * terminal that settled is never lost and never asked twice. Without a response it books the
 * request, before the terminal is called. With one it keeps what the terminal answered: only for
 * a booked request, and once: the same answer again changes nothing, another is refused.
 */
export const saveTerminalResult = (till: Till, input: z.infer<typeof TerminalInput>) =>
  db.transaction(
    async (tx) => {
      const cover = await editableCover(tx, till, input.id);

      const owner = cover.details.find((one) =>
        one.terminalResults.some((result) => result.id === input.resultId),
      );

      const booked = owner?.terminalResults.find((result) => result.id === input.resultId);

      if (owner && owner.paidType !== input.bank) {
        throw refused('Терминалын үр дүнгийн банк таарахгүй байна');
      }

      if (booked?.response !== undefined) {
        if (input.response && input.response !== booked.response) {
          throw new ORPCError('CONFLICT', { message: 'Терминалын үр дүнг солихгүй' });
        }

        return cover;
      }

      const { response } = input;

      if (!response && booked) return cover;

      if (response && !booked) throw refused('Терминалын хүсэлтийг эхлээд бүртгэнэ');

      const now = new Date();

      await tx
        .update(covers)
        .set({
          details: withResults(cover.details, input.bank, (results) =>
            response
              ? results.map((one) => (one.id === input.resultId ? { ...one, response } : one))
              : [...results, { id: input.resultId, createdAt: now.toISOString() }],
          ),
          updatedBy: till.userId,
          updatedAt: now,
        })
        .where(eq(covers.id, cover.id));

      return coverOf(tx, till, cover.id);
    },
    { behavior: 'immediate' },
  );
