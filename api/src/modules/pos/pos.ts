import { ORPCError } from '@orpc/server';
import { asc, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { pos, posCovers, posTokens } from '#/db/schema.ts';
import { PaymentType, TILL_ORDER_TYPES } from '#/db/till.ts';
import { checkReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

// A warehouse's or store's tills, as one POS: who works them, how they take money and what they
// check. The place's POS hub pulls these with its token (`client/`), and its till sells by them,
// offline too.

const { orgId: _orgId, ...columns } = getTableColumns(pos);

const Pos = createSelectSchema(pos, { paymentTypes: z.array(PaymentType) })
  .omit({ orgId: true })
  .extend({ hasToken: z.boolean() });

const Id = z.string().trim().min(1).max(100);

const Ids = z.array(Id).max(200);

/**
 * A POS's settings. None has a default here: a change names only what it changes, and a new POS
 * takes the table's defaults for what it leaves out.
 */
const PosFields = z
  .object({
    name: z.string().trim().min(1).max(200),
    adminIds: Ids,
    cashierIds: Ids,
    paymentTypes: z
      .array(PaymentType)
      .max(30)
      .refine(
        (types) => new Set(types.map((type) => type.type)).size === types.length,
        'Two payment types have one code',
      )
      .refine((types) => types.every((type) => type.type !== 'cash'), 'Cash is always taken'),
    gatewayIds: Ids,
    allowTypes: z.array(z.enum(TILL_ORDER_TYPES)).min(1).max(TILL_ORDER_TYPES.length),
    beginNumber: z.string().trim().max(30).nullable(),
    maxSkipNumber: z.int().min(0).max(100_000).nullable(),
    banFractions: z.boolean(),
    showRemainder: z.boolean(),
    checkRemainder: z.boolean(),
    issueEbarimt: z.boolean(),
    ebarimtId: Id.nullable(),
    orderPassword: z.string().max(100).nullable(),
    cashierDiscountLimit: z.int().min(0).max(100),
    adminDiscountLimit: z.int().min(0).max(100),
    cashierSeesReport: z.boolean(),
  })
  .partial();

const posErrors = {
  POS_TAKEN: { status: 409, message: 'This place has a POS already' },
};

export const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such POS' });

/** The POS with whether a hub has a token for it. */
export const posFor = async (tx: Tx, id: string) => {
  const [found] = await tx.select(columns).from(pos).where(eq(pos.id, id));

  if (!found) throw notFound();

  const [token] = await tx
    .select({ posId: posTokens.posId })
    .from(posTokens)
    .where(eq(posTokens.posId, id));

  return { ...found, hasToken: token !== undefined };
};

/** A POS sells at a warehouse or a store the member works at. */
const checkPlace = async (tx: Tx, member: { orgId: string; userId: string }, branchId: string) => {
  await sellingPlaceOf(tx, branchId);
  await checkReach(member, branchId);
};

const list = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({
    method: 'GET',
    summary: 'List the places’ POSes, with whether a hub is set up for each',
  })
  .input(z.object({}).optional())
  .output(z.object({ items: z.array(Pos) }))
  .handler(async ({ context: { tx, member } }) => {
    const rows = await tx.select(columns).from(pos).orderBy(asc(pos.createdAt));

    // Tokens have no row-level security: the hub's request names no organisation.
    const tokens = await tx
      .select({ posId: posTokens.posId })
      .from(posTokens)
      .where(eq(posTokens.posOrgId, member.orgId));

    const withToken = new Set(tokens.map((token) => token.posId));

    return { items: rows.map((row) => ({ ...row, hasToken: withToken.has(row.id) })) };
  });

const get = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({ method: 'GET', summary: 'Get a POS' })
  .input(z.object({ id: Id }))
  .output(Pos)
  .handler(({ input, context: { tx } }) => posFor(tx, input.id));

const create = writes(PERMISSIONS.settingsManage)
  .route({
    summary: 'Give a warehouse or store its POS: its hub then sets up with a token issued for it',
  })
  .errors(posErrors)
  .input(PosFields.required({ name: true }).extend({ branchId: Id }))
  .output(Pos)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await checkPlace(tx, member, input.branchId);

    const [made] = await tx
      .insert(pos)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .onConflictDoNothing()
      .returning({ id: pos.id });

    if (!made) throw errors.POS_TAKEN();

    return posFor(tx, made.id);
  });

const update = writes(PERMISSIONS.settingsManage)
  .route({ summary: 'Change a POS; its hub pulls the change within a minute' })
  .input(PosFields.extend({ id: Id }))
  .output(Pos)
  .handler(async ({ input: { id, ...fields }, context: { tx } }) => {
    await posFor(tx, id);
    await tx.update(pos).set(fields).where(eq(pos.id, id));

    return posFor(tx, id);
  });

const remove = writes(PERMISSIONS.settingsManage)
  .route({ summary: 'Remove a POS with its token and cash-ups; its orders stay' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    await posFor(tx, input.id);
    await tx.delete(posTokens).where(eq(posTokens.posId, input.id));
    await tx.delete(posCovers).where(eq(posCovers.posId, input.id));
    await tx.delete(pos).where(eq(pos.id, input.id));

    return { id: input.id };
  });

export const posProcedures = { list, get, create, update, remove };
