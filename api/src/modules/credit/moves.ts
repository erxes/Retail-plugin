import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, getTableColumns, ilike, or } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { creditMoves, REPAYMENT_METHODS } from '#/db/schema.ts';
import { companyMatches, companyOf } from '#/modules/contacts/companies.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockCredit, standingOf } from './ledger.ts';

const { orgId: _orgId, ...columns } = getTableColumns(creditMoves);

const CreditMove = createSelectSchema(creditMoves).omit({ orgId: true });

const FILTER_FIELDS = {
  'subject.reason': { type: 'select', expr: creditMoves.reason },
  'subject.method': { type: 'select', expr: creditMoves.method },
  'subject.companyId': { type: 'company', expr: creditMoves.companyId },
  'subject.amount': { type: 'number', expr: creditMoves.amount },
  'subject.dueAt': { type: 'date', expr: creditMoves.dueAt },
  'subject.occurredAt': { type: 'date', expr: creditMoves.occurredAt },
  'subject.createdBy': { type: 'member', expr: creditMoves.createdBy },
} satisfies FilterFields;

const refused = (message: string) => new ORPCError('CREDIT_REFUSED', { status: 400, message });

const When = z.coerce
  .date()
  .optional()
  .transform((value) => value ?? new Date());

const list = reads(PERMISSIONS.creditView)
  .route({ method: 'GET', summary: 'List credit moves: charges, repayments, adjustments' })
  .input(
    z.object({
      companyId: z.string().optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(CreditMove))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      input.companyId ? eq(creditMoves.companyId, input.companyId) : undefined,
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
      input.search
        ? or(
            companyMatches(creditMoves.companyId, input.search),
            ilike(creditMoves.note, `%${escapeLike(input.search)}%`),
          )
        : undefined,
    );

    const rows = await tx
      .select(columns)
      .from(creditMoves)
      .where(where)
      .orderBy(desc(creditMoves.occurredAt), desc(creditMoves.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(creditMoves).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const moveOf = async (tx: Tx, id: string) => {
  const [move] = await tx.select(columns).from(creditMoves).where(eq(creditMoves.id, id));

  if (!move) throw new ORPCError('NOT_FOUND', { message: 'No such credit move' });

  return move;
};

const repay = writes(PERMISSIONS.creditManage)
  .route({ summary: 'Take a repayment from a company; it pays the oldest debt first' })
  .input(
    z.object({
      companyId: z.string(),
      amount: z.number().int().positive(),
      method: z.enum(REPAYMENT_METHODS),
      occurredAt: When,
      note: z.string().trim().max(2000).default(''),
    }),
  )
  .output(CreditMove)
  .handler(async ({ input, context: { tx, member } }) => {
    await companyOf(tx, input.companyId);
    await lockCredit(tx, input.companyId);

    if (input.amount > (await standingOf(tx, input.companyId)).balance)
      throw refused('The repayment is more than the company owes');

    const [created] = await tx
      .insert(creditMoves)
      .values({
        ...input,
        amount: -input.amount,
        orgId: member.orgId,
        reason: 'repayment',
        createdBy: member.userId,
      })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const adjust = writes(PERMISSIONS.creditManage)
  .route({ summary: 'Set a company’s debt right by hand, with why and when it falls due' })
  .input(
    z.object({
      companyId: z.string(),
      amount: z
        .number()
        .int()
        .refine((amount) => amount !== 0, { message: 'Add or take off at least 1' }),
      dueAt: z.coerce
        .date()
        .nullish()
        .transform((value) => value ?? null),
      note: z.string().trim().min(1).max(2000),
    }),
  )
  .output(CreditMove)
  .handler(async ({ input, context: { tx, member } }) => {
    if (input.dueAt && input.amount < 0) throw refused('Only added debt falls due');

    await companyOf(tx, input.companyId);
    await lockCredit(tx, input.companyId);

    if (input.amount < 0 && (await standingOf(tx, input.companyId)).balance + input.amount < 0)
      throw refused('The company would owe less than nothing');

    const [created] = await tx
      .insert(creditMoves)
      .values({ ...input, orgId: member.orgId, reason: 'adjustment', createdBy: member.userId })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const remove = writes(PERMISSIONS.creditManage)
  .route({ summary: 'Delete a repayment or adjustment entered by mistake' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    const move = await moveOf(tx, input.id);

    if (move.reason === 'charge')
      throw refused('A charge goes with its order: take the order back instead');

    if (move.reason === 'return') throw refused('A return’s refund goes with its return');

    await lockCredit(tx, move.companyId);

    if (move.amount > 0 && (await standingOf(tx, move.companyId)).balance - move.amount < 0)
      throw refused('The company would owe less than nothing');

    await tx.delete(creditMoves).where(eq(creditMoves.id, input.id));

    return { id: input.id };
  });

export const moveProcedures = { moves: list, repay, adjust, removeMove: remove };
