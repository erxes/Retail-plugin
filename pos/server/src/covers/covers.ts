import { ORPCError } from '@orpc/server';
import type { CoverDetail } from '@retail/api/pos-client';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '#/db/client.ts';
import { covers } from '#/db/schema.ts';
import { writeLog } from '#/logs/write.ts';
import { tillProcedure } from '#/orders/orders.ts';
import type { Till } from '#/orders/save.ts';
import { fetchAmounts } from './amounts.ts';
import { reopenSentBackQuietly } from './reopen.ts';
import { CoverInput, CoverRow, TerminalInput } from './shapes.ts';
import { coverOf, editableCover, isAdmin, meaningful, settlingBanks } from './stored.ts';
import { saveTerminalResult } from './terminal.ts';

const CoverId = z.object({ id: z.string().min(1) });

/** The cash-ups that ended in the range, newest first. */
const list = tillProcedure
  .input(
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      page: z.int().min(1).default(1),
      perPage: z.int().min(1).max(100).default(20),
    }),
  )
  .output(z.array(CoverRow))
  .handler(({ context: { till }, input }) =>
    db
      .select()
      .from(covers)
      .where(
        and(
          eq(covers.posId, till.posId),
          isAdmin(till) ? undefined : eq(covers.userId, till.userId),
          input.from ? gte(covers.endAt, input.from) : undefined,
          input.to ? lte(covers.endAt, input.to) : undefined,
        ),
      )
      .orderBy(desc(covers.endAt))
      .limit(input.perPage)
      .offset((input.page - 1) * input.perPage),
  );

const detail = tillProcedure
  .input(CoverId)
  .output(CoverRow)
  .handler(({ context: { till }, input }) => coverOf(db, till, input.id));

/** Counts the cashier's takings up to `endAt` into a cash-up (`fetchAmounts`). */
const amounts = tillProcedure
  .input(z.object({ id: z.string().min(1).optional(), endAt: z.coerce.date() }))
  .output(CoverRow)
  .handler(({ context: { till }, input }) => fetchAmounts(till, input));

/**
 * The cash-up's parts with what the cashier counted. What the orders took and the terminals'
 * settlements stay the hub's; the cash is what its notes add up to.
 */
const countedInto = (
  till: Till,
  kept: CoverDetail[],
  typed: z.infer<typeof CoverInput>['details'],
) =>
  [...new Set([...kept, ...typed].map((one) => one.paidType))]
    .map((paidType): CoverDetail => {
      const before = kept.find((one) => one.paidType === paidType);
      const count = typed.find((one) => one.paidType === paidType);
      const paidSummary = count?.paidSummary ?? before?.paidSummary ?? [];
      const notes = paidSummary.reduce((sum, note) => sum + note.amount, 0);
      const total = paidType === 'cash' && paidSummary.length ? notes : count?.counted;

      return {
        paidType,
        expected: before?.expected ?? 0,
        counted: count ? (total ?? 0) : (before?.counted ?? 0),
        paidSummary,
        terminalResults: before?.terminalResults ?? [],
      };
    })
    .filter(meaningful(till));

/** Saves what the cashier counted and noted on a cash-up not yet confirmed. */
const save = tillProcedure
  .input(CoverInput)
  .output(CoverRow)
  .handler(({ context: { till }, input }) =>
    db.transaction(
      async (tx) => {
        const cover = await editableCover(tx, till, input.id);
        const types = input.details.map((one) => one.paidType);

        if (new Set(types).size !== types.length) {
          throw new ORPCError('BAD_REQUEST', { message: 'Төлбөрийн төрөл давхардсан байна' });
        }

        await tx
          .update(covers)
          .set({
            description: input.description ?? null,
            details: countedInto(till, cover.details, input.details),
            updatedBy: till.userId,
            updatedAt: new Date(),
          })
          .where(eq(covers.id, cover.id));

        return coverOf(tx, till, cover.id);
      },
      { behavior: 'immediate' },
    ),
  );

/**
 * Confirms a cash-up; the outbox sends it to sales. One still waiting on a terminal it asked to
 * settle is refused, as the old client refused to publish it, and so is one with a bank's card
 * type that never settled: the old form asked for it on Save, which the list's Confirm got round.
 */
const confirm = tillProcedure
  .input(CoverId)
  .output(CoverRow)
  .handler(({ context: { till }, input }) =>
    db.transaction(
      async (tx) => {
        const cover = await editableCover(tx, till, input.id);

        const waiting = cover.details.some((one) =>
          one.terminalResults.some((result) => result.response === undefined),
        );

        if (waiting) {
          throw new ORPCError('CONFLICT', {
            message: 'Терминалын хүлээгдэж буй үр дүнг эхлээд хадгална уу',
          });
        }

        const unsettled = settlingBanks(till).find(
          (bank) =>
            !cover.details.some((one) => one.paidType === bank && one.terminalResults.length),
        );

        if (unsettled) {
          throw new ORPCError('CONFLICT', {
            message: `Банкны терминалаас хаалтаа татна уу: ${unsettled}`,
          });
        }

        await tx
          .update(covers)
          .set({
            status: 'confirm',
            syncState: 'pending',
            syncError: null,
            updatedBy: till.userId,
            updatedAt: new Date(),
          })
          .where(eq(covers.id, cover.id));

        return coverOf(tx, till, cover.id);
      },
      { behavior: 'immediate' },
    ),
  );

/** Deletes a cash-up not yet confirmed, logging what it held, its terminals' answers included. */
const remove = tillProcedure
  .input(CoverId)
  .output(CoverId)
  .handler(({ context: { till }, input }) =>
    db.transaction(
      async (tx) => {
        const cover = await editableCover(tx, till, input.id);

        await tx.delete(covers).where(eq(covers.id, cover.id));
        await writeLog(tx, {
          posId: till.posId,
          source: 'cover',
          action: 'delete',
          userId: till.userId,
          coverId: cover.id,
          changes: (['beginAt', 'endAt', 'status', 'description', 'details'] as const).map(
            (field) => ({ field, oldValue: cover[field], newValue: null }),
          ),
        });

        return { id: cover.id };
      },
      { behavior: 'immediate' },
    ),
  );

/** Books a settlement asked of a bank's terminal, then keeps its answer (`saveTerminalResult`). */
const terminalResult = tillProcedure
  .input(TerminalInput)
  .output(CoverRow)
  .handler(({ context: { till }, input }) => saveTerminalResult(till, input));

/** Opens again the cash-ups the office sent back; a hub offline has none to open yet. */
const reopen = tillProcedure
  .output(z.object({ reopened: z.int().min(0) }))
  .handler(async ({ context: { till } }) => ({
    reopened: await reopenSentBackQuietly(till.posId, till.token),
  }));

export const coverProcedures = {
  list,
  detail,
  fetchAmounts: amounts,
  save,
  confirm,
  remove,
  terminalResult,
  reopen,
};
