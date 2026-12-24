import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, isNull } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { pos, posCovers, posDevices } from '#/db/schema.ts';
import { GIFT_VOUCHER, PaymentType, TILL_ORDER_TYPES } from '#/db/till.ts';
import { checkReach, reachOf, withinReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

// A warehouse's or store's tills, as one POS: who works them, how they take money and what they
// check. Each till (`devices.ts`) pulls these with its token (`client/`) and sells by them, offline
// too.

const { orgId: _orgId, ...columns } = getTableColumns(pos);

const Pos = createSelectSchema(pos, { paymentTypes: z.array(PaymentType) })
  .omit({ orgId: true })
  .extend({
    /** Its tills now (`tillsOf`). */
    deviceCount: z.int().min(0),
  });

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
      .refine(
        (types) => types.every(({ type }) => type !== 'cash' && type !== GIFT_VOUCHER),
        'Cash and gift vouchers are always taken',
      ),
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

/** A POS's tills: the devices set up for it and not disconnected. */
export const tillsOf = (tx: Tx) =>
  tx.$count(posDevices, and(eq(posDevices.posId, pos.id), isNull(posDevices.disconnectedAt)));

const shown = (tx: Tx) => ({ ...columns, deviceCount: tillsOf(tx) });

const posFor = async (tx: Tx, id: string) => {
  const [found] = await tx.select(shown(tx)).from(pos).where(eq(pos.id, id));

  if (!found) throw notFound();

  return found;
};

type Asker = Parameters<typeof checkReach>[0];

/** A POS sells at a warehouse or a store the member works at. */
const checkPlace = async (tx: Tx, member: Asker, branchId: string) => {
  await sellingPlaceOf(tx, branchId);
  await checkReach(member, branchId);
};

/** The POS, refused to a member who does not work at its place. */
const posInReach = async (tx: Tx, member: Asker, id: string) => {
  const found = await posFor(tx, id);

  await checkReach(member, found.branchId);

  return found;
};

/** Refuses a member who does not work at the POS's place. */
export const checkPosReach = async (tx: Tx, member: Asker, id: string) => {
  await posInReach(tx, member, id);
};

const list = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({
    method: 'GET',
    summary:
      'List the POSes of the places the member works at, with how many tills each has connected',
  })
  .input(z.object({}).optional())
  .output(z.object({ items: z.array(Pos) }))
  .handler(async ({ context: { tx, member } }) => ({
    items: await tx
      .select(shown(tx))
      .from(pos)
      .where(withinReach(await reachOf(member), pos.branchId))
      .orderBy(asc(pos.createdAt)),
  }));

const get = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({ method: 'GET', summary: 'Get a POS' })
  .input(z.object({ id: Id }))
  .output(Pos)
  .handler(({ input, context: { tx, member } }) => posInReach(tx, member, input.id));

const create = writes(PERMISSIONS.settingsManage)
  .route({
    summary: 'Give a warehouse or store its POS: devices are then set up as its tills',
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
  .route({ summary: 'Change a POS; its tills pull the change within a minute' })
  .input(PosFields.extend({ id: Id }))
  .output(Pos)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    await checkPosReach(tx, member, id);
    await tx.update(pos).set(fields).where(eq(pos.id, id));

    return posFor(tx, id);
  });

const remove = writes(PERMISSIONS.settingsManage)
  .route({ summary: 'Remove a POS with its tills and cash-ups; its orders stay' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await checkPosReach(tx, member, input.id);
    await tx.delete(posCovers).where(eq(posCovers.posId, input.id));
    // Its devices and setup codes go with it.
    await tx.delete(pos).where(eq(pos.id, input.id));

    return { id: input.id };
  });

export const posProcedures = { list, get, create, update, remove };
