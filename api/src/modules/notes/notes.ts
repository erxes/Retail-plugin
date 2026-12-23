import { QueryBoolean } from '@erxes/core-contract';
import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, getTableColumns, isNotNull, isNull, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { companies, NOTE_KINDS, notes, orders } from '#/db/schema.ts';
import { publishEvent } from '#/events.ts';
import { companyOf } from '#/modules/contacts/companies.ts';
import { picksOrder } from '#/modules/fulfilment/lists.ts';
import { checkReach, reachOf, withinReach } from '#/modules/places/access.ts';
import { checkReachOf } from '#/modules/selling/orders.ts';
import { orderWithLines } from '#/modules/selling/rows.ts';
import { drivesOrder } from '#/modules/trips/stops.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

// What someone out of the office writes to it from the work they are at: a shop's complaint a
// driver or a rep hears, a keeper's question about an order. The office answers on Today; the
// answer shows where the note was written.

const { orgId: _orgId, clientKey: _clientKey, ...noteColumns } = getTableColumns(notes);

const Note = createSelectSchema(notes).omit({ orgId: true, clientKey: true }).extend({
  orderNumber: z.string().nullable(),
  companyName: z.string().nullable(),
});

const noteRows = (tx: Tx) =>
  tx
    .select({ ...noteColumns, orderNumber: orders.number, companyName: companies.primaryName })
    .from(notes)
    .leftJoin(orders, eq(orders.id, notes.orderId))
    .leftJoin(companies, eq(companies.id, notes.companyId));

const noteOf = async (tx: Tx, id: string) => {
  const [note] = await noteRows(tx).where(eq(notes.id, id));

  if (!note) throw new ORPCError('NOT_FOUND', { message: 'No such note' });

  return note;
};

type Member = Pick<PluginMember, 'orgId' | 'userId' | 'can'>;

/** Who sees an order writes about it: its driver, a keeper who picks it, who sells or runs it. */
const checkSees = async (
  tx: Tx,
  member: Member,
  order: { id: string; branchId: string; toBranchId: string | null },
) => {
  if (await drivesOrder(tx, order.id, member.userId)) return;

  if (member.can(PERMISSIONS.orderView) || member.can(PERMISSIONS.orderAccept)) {
    await checkReachOf(member, order);

    return;
  }

  if (!(await picksOrder(tx, member, order.id)))
    throw new ORPCError('FORBIDDEN', { message: 'You do not work on this order' });
};

const Id = z.string().trim().min(1).max(100);

const NoteInput = z.object({
  kind: z.enum(NOTE_KINDS),
  text: z.string().trim().min(1).max(2000),
  orderId: Id.optional(),
  /** The shop it is about, when it is about no order; an order's note names its shop. */
  companyId: Id.optional(),
  /** The place whose office answers; an order's note goes to the place it leaves from. */
  branchId: Id.optional(),
  /** The phone's own id for it: sent again, it answers the note it made. */
  clientKey: z.string().trim().min(1).max(100).optional(),
});

/** What a note is about and whose office answers it. */
const aboutOf = async (tx: Tx, member: Member, input: z.infer<typeof NoteInput>) => {
  if (input.orderId) {
    const order = await orderWithLines(tx, input.orderId);

    await checkSees(tx, member, order);

    return { orderId: order.id, companyId: order.companyId, branchId: order.branchId };
  }

  if (!input.branchId || !input.companyId)
    throw new ORPCError('BAD_REQUEST', { message: 'Say the order it is about, or the shop' });

  await checkReach(member, input.branchId);

  return {
    orderId: null,
    companyId: (await companyOf(tx, input.companyId)).id,
    branchId: input.branchId,
  };
};

const list = reads(
  PERMISSIONS.orderView,
  PERMISSIONS.orderAccept,
  PERMISSIONS.pickWork,
  PERMISSIONS.tripDrive,
)
  .route({
    method: 'GET',
    summary:
      'List the complaints and questions written to the office, the unanswered first, the newest first: every one of the member’s places for who sees orders, else their own',
  })
  .input(
    z.object({
      orderId: Id.optional(),
      companyId: Id.optional(),
      branchId: Id.optional(),
      /** Waiting for an answer, or answered. */
      open: QueryBoolean.optional(),
      /** Only what the member wrote: where they read the answers. */
      mine: QueryBoolean.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(z.object({ items: z.array(Note), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;
    const office = member.can(PERMISSIONS.orderView) || member.can(PERMISSIONS.orderAccept);

    const rows = await noteRows(tx)
      .where(
        and(
          office ? withinReach(await reachOf(member), notes.branchId) : undefined,
          !office || input.mine ? eq(notes.createdBy, member.userId) : undefined,
          input.orderId ? eq(notes.orderId, input.orderId) : undefined,
          input.companyId ? eq(notes.companyId, input.companyId) : undefined,
          input.branchId ? eq(notes.branchId, input.branchId) : undefined,
          input.open === undefined
            ? undefined
            : input.open
              ? isNull(notes.answeredAt)
              : isNotNull(notes.answeredAt),
        ),
      )
      .orderBy(sql`${notes.answeredAt} is not null`, desc(notes.createdAt), desc(notes.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

/** What a note's event is about: its order's timeline, or the note itself. */
const entityOf = (note: { id: string; orderId: string | null }) =>
  note.orderId
    ? { entityType: 'retail.order' as const, entityId: note.orderId }
    : { entityType: 'retail.note' as const, entityId: note.id };

const create = writes(
  PERMISSIONS.orderSell,
  PERMISSIONS.orderAccept,
  PERMISSIONS.pickWork,
  PERMISSIONS.tripDrive,
)
  .route({
    summary:
      'Write to the office: a shop’s complaint or a question, about an order or a shop. Sent again with the same clientKey, it is one note',
  })
  .input(NoteInput)
  .output(Note)
  .handler(async ({ input, context: { tx, member } }) => {
    const about = await aboutOf(tx, member, input);

    const [made] = await tx
      .insert(notes)
      .values({
        ...about,
        orgId: member.orgId,
        kind: input.kind,
        text: input.text,
        clientKey: input.clientKey ?? null,
        createdBy: member.userId,
      })
      .onConflictDoNothing({ target: [notes.orgId, notes.createdBy, notes.clientKey] })
      .returning({ id: notes.id });

    if (!made) {
      const [sent] = await tx
        .select({ id: notes.id })
        .from(notes)
        .where(and(eq(notes.createdBy, member.userId), eq(notes.clientKey, input.clientKey ?? '')));

      return noteOf(tx, sent?.id ?? '');
    }

    const note = await noteOf(tx, made.id);

    await publishEvent(tx, member.orgId, {
      type: 'retail.note.written',
      summary: note.text,
      payload: { noteId: note.id, kind: note.kind, text: note.text, orderNumber: note.orderNumber },
      subjectType: note.companyId ? 'company' : null,
      subjectId: note.companyId,
      ...entityOf(note),
      notify: null,
      dedupeKey: `${note.id}:written`,
      actorUserId: member.userId,
    });

    return note;
  });

const answer = writes(PERMISSIONS.orderAccept)
  .route({
    summary: 'Answer a complaint or question: who wrote it sees the answer where they wrote',
  })
  .input(z.object({ id: Id, answer: z.string().trim().min(1).max(2000) }))
  .output(Note)
  .handler(async ({ input, context: { tx, member } }) => {
    const before = await noteOf(tx, input.id);

    await checkReach(member, before.branchId);
    await tx
      .update(notes)
      .set({ answer: input.answer, answeredBy: member.userId, answeredAt: new Date() })
      .where(eq(notes.id, input.id));

    const note = await noteOf(tx, input.id);

    await publishEvent(tx, member.orgId, {
      type: 'retail.note.answered',
      summary: input.answer,
      payload: {
        noteId: note.id,
        kind: note.kind,
        text: note.text,
        answer: input.answer,
        orderNumber: note.orderNumber,
      },
      subjectType: note.companyId ? 'company' : null,
      subjectId: note.companyId,
      ...entityOf(note),
      notify:
        note.createdBy === member.userId
          ? null
          : { userIds: [note.createdBy], title: `Answered: ${note.text.slice(0, 80)}` },
      dedupeKey: `${note.id}:answered:${note.answeredAt?.getTime() ?? 0}`,
      actorUserId: member.userId,
    });

    return note;
  });

export const noteProcedures = { list, create, answer };
