import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, getTableColumns, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { COUPON_STATUSES, coupons, ORDER_KEPT, orders, posHolds, vouchers } from '#/db/schema.ts';
import { COUPON_KINDS } from '#/db/till.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { couponOff } from './couponOff.ts';
import type { AskedFor } from './holds.ts';

const { orgId: _orgId, ...columns } = getTableColumns(coupons);

const kept = inArray(orders.status, [...ORDER_KEPT]);

/** The orders that have the coupon: the ones kept, and the tills' still to come. */
const usedOf = (tx: Tx) =>
  sql`${tx.$count(orders, and(eq(orders.couponId, coupons.id), kept))} + ${tx.$count(posHolds, eq(posHolds.couponId, coupons.id))}`.mapWith(
    Number,
  );

const Coupon = createSelectSchema(coupons).omit({ orgId: true }).extend({ used: z.number() });

const FILTER_FIELDS = {
  'subject.kind': { type: 'select', expr: coupons.kind },
  'subject.status': { type: 'select', expr: coupons.status },
  'subject.endsAt': { type: 'date', expr: coupons.endsAt },
  'subject.createdAt': { type: 'date', expr: coupons.createdAt },
} satisfies FilterFields;

const When = z.coerce
  .date()
  .nullish()
  .transform((value) => value ?? null);

const CouponInput = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .transform((code) => code.toUpperCase()),
    name: z.string().trim().max(200).default(''),
    kind: z.enum(COUPON_KINDS),
    value: z.number().int().positive(),
    minTotal: z.number().int().min(0).default(0),
    startsAt: When,
    endsAt: When,
    usageLimit: z
      .number()
      .int()
      .positive()
      .nullish()
      .transform((limit) => limit ?? null),
  })
  .refine((coupon) => coupon.kind !== 'percent' || coupon.value <= 100, {
    message: 'A percent is at most 100',
    path: ['value'],
  })
  .refine((coupon) => !coupon.startsAt || !coupon.endsAt || coupon.startsAt < coupon.endsAt, {
    message: 'A coupon ends after it starts',
    path: ['endsAt'],
  });

const couponErrors = {
  CODE_TAKEN: { status: 409, message: 'Another coupon or voucher has this code' },
  IN_USE: { status: 409, message: 'Orders used this coupon: archive it instead' },
};

const couponOf = async (tx: Tx, id: string) => {
  const [coupon] = await tx
    .select({ ...columns, used: usedOf(tx) })
    .from(coupons)
    .where(eq(coupons.id, id));

  if (!coupon) throw new ORPCError('NOT_FOUND', { message: 'No such coupon' });

  return coupon;
};

/** A till takes a coupon or a voucher by its code alone, so no two of either have the same. */
const codeTaken = async (tx: Tx, code: string, id = '') =>
  (await tx.$count(coupons, and(eq(coupons.code, code), ne(coupons.id, id)))) > 0 ||
  (await tx.$count(vouchers, eq(vouchers.code, code))) > 0;

/** The coupon of a code, locked: two orders can't both have the last use of it. */
export const couponByCode = async (tx: Tx, code: string) => {
  const [coupon] = await tx
    .select(columns)
    .from(coupons)
    .where(and(eq(coupons.code, code.trim().toUpperCase()), eq(coupons.status, 'active')))
    .for('update');

  return coupon;
};

const REFUSALS = {
  early: 'The coupon is not valid now',
  over: 'The coupon is not valid now',
  minimum: 'The order is below the coupon’s minimum',
  used: 'The coupon is used up',
};

export type CouponRefusal = keyof typeof REFUSALS;

/** Why a coupon takes nothing off an order now; null when it does. */
export const whyNotCoupon = async (
  tx: Tx,
  coupon: NonNullable<Awaited<ReturnType<typeof couponByCode>>>,
  { subtotal, orderId = '', clientKey = '' }: AskedFor & { subtotal: number },
): Promise<CouponRefusal | null> => {
  const now = new Date();

  if (coupon.startsAt && coupon.startsAt > now) return 'early';

  if (coupon.endsAt && coupon.endsAt <= now) return 'over';

  if (subtotal < coupon.minTotal) return 'minimum';

  if (coupon.usageLimit === null) return null;

  const others =
    (await tx.$count(orders, and(eq(orders.couponId, coupon.id), kept, ne(orders.id, orderId)))) +
    (await tx.$count(
      posHolds,
      and(eq(posHolds.couponId, coupon.id), ne(posHolds.clientKey, clientKey)),
    ));

  return others >= coupon.usageLimit ? 'used' : null;
};

const refused = (message: string) => new ORPCError('COUPON_REFUSED', { status: 400, message });

export const couponDiscount = async (
  tx: Tx,
  { code, subtotal, orderId }: { code: string; subtotal: number; orderId: string },
) => {
  const coupon = await couponByCode(tx, code);

  if (!coupon) throw refused('No such coupon');

  const why = await whyNotCoupon(tx, coupon, { subtotal, orderId });

  if (why) throw refused(REFUSALS[why]);

  return { couponId: coupon.id, discount: couponOff(coupon, subtotal) };
};

const list = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'List coupons, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Coupon))
  .handler(async ({ input, context: { tx } }) => {
    const like = input.search ? `%${escapeLike(input.search)}%` : undefined;

    const where = and(
      compileFilter(FILTER_FIELDS, input.filter),
      like ? or(ilike(coupons.code, like), ilike(coupons.name, like)) : undefined,
    );

    const rows = await tx
      .select({ ...columns, used: usedOf(tx) })
      .from(coupons)
      .where(where)
      .orderBy(desc(coupons.createdAt), desc(coupons.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(coupons).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const get = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'Get one coupon and how many orders used it' })
  .input(z.object({ id: z.string() }))
  .output(Coupon)
  .handler(async ({ input, context: { tx } }) => couponOf(tx, input.id));

const create = writes(PERMISSIONS.loyaltyManage)
  .route({ summary: 'Add a coupon' })
  .errors(couponErrors)
  .input(CouponInput)
  .output(Coupon)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (await codeTaken(tx, input.code)) throw errors.CODE_TAKEN();

    const [created] = await tx
      .insert(coupons)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning({ id: coupons.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return couponOf(tx, created.id);
  });

const update = writes(PERMISSIONS.loyaltyManage)
  .route({ summary: 'Change a coupon' })
  .errors(couponErrors)
  .input(CouponInput.safeExtend({ id: z.string() }))
  .output(Coupon)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    await couponOf(tx, id);

    if (await codeTaken(tx, fields.code, id)) throw errors.CODE_TAKEN();

    await tx.update(coupons).set(fields).where(eq(coupons.id, id));

    return couponOf(tx, id);
  });

const setStatus = writes(PERMISSIONS.loyaltyManage)
  .route({
    summary:
      'Archive a coupon, or bring it back. Archived, it is off the tills’ orders still to come that had it, for ones a broken till left',
  })
  .input(z.object({ id: z.string(), status: z.enum(COUPON_STATUSES) }))
  .output(Coupon)
  .handler(async ({ input, context: { tx } }) => {
    await couponOf(tx, input.id);

    await tx.update(coupons).set({ status: input.status }).where(eq(coupons.id, input.id));

    if (input.status === 'archived')
      await tx.update(posHolds).set({ couponId: null }).where(eq(posHolds.couponId, input.id));

    return couponOf(tx, input.id);
  });

const remove = writes(PERMISSIONS.loyaltyManage)
  .route({ summary: 'Delete a coupon no order has used' })
  .errors(couponErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    // A till's order has it already, or an order has or had it.
    if (
      (await couponOf(tx, input.id)).used > 0 ||
      (await tx.$count(orders, eq(orders.couponId, input.id))) > 0
    )
      throw errors.IN_USE();

    await tx.delete(coupons).where(eq(coupons.id, input.id));

    return { id: input.id };
  });

export const couponProcedures = { list, get, create, update, setStatus, remove };
