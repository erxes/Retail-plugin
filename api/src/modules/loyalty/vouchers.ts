import { randomBytes } from 'node:crypto';
import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, getTableColumns, ilike, inArray, ne, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  coupons,
  ORDER_KEPT,
  orders,
  pos,
  posHolds,
  VOUCHER_STATUSES,
  vouchers,
} from '#/db/schema.ts';
import { activeCustomerOf } from '#/modules/contacts/customers.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';
import type { AskedFor } from './holds.ts';

const { orgId: _orgId, ...columns } = getTableColumns(vouchers);

const holding = inArray(orders.status, [...ORDER_KEPT]);

const withOrder = {
  ...columns,
  orderId: sql<
    string | null
  >`(select spent.id from ${orders} spent where spent.voucher_id = ${vouchers}.id and spent.status in (${sql.join(
    ORDER_KEPT.map((status) => sql`${status}`),
    sql`, `,
  )}) limit 1)`,
  heldBy: sql<
    string | null
  >`(select till.name from ${posHolds} held join ${pos} till on till.id = held.pos_id where held.voucher_id = ${vouchers}.id)`,
};

const Voucher = createSelectSchema(vouchers).omit({ orgId: true }).extend({
  orderId: z.string().nullable(),
  /** The POS that has it on an order retail doesn't have yet. */
  heldBy: z.string().nullable(),
});

const FILTER_FIELDS = {
  'subject.status': { type: 'select', expr: vouchers.status },
  'subject.customerId': { type: 'customer', expr: vouchers.customerId },
  'subject.amount': { type: 'number', expr: vouchers.amount },
  'subject.expiresAt': { type: 'date', expr: vouchers.expiresAt },
  'subject.createdAt': { type: 'date', expr: vouchers.createdAt },
} satisfies FilterFields;

const VoucherInput = z.object({
  code: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((code) => code?.toUpperCase() || randomBytes(5).toString('hex').toUpperCase()),
  amount: z.number().int().positive(),
  customerId: z
    .string()
    .trim()
    .min(1)
    .nullish()
    .transform((id) => id ?? null),
  expiresAt: z.coerce
    .date()
    .nullish()
    .transform((value) => value ?? null),
  note: z.string().trim().max(2000).default(''),
});

const voucherErrors = {
  CODE_TAKEN: { status: 409, message: 'Another coupon or voucher has this code' },
  SPENT: { status: 409, message: 'An order spent this voucher' },
};

const voucherOf = async (tx: Tx, id: string) => {
  const [voucher] = await tx.select(withOrder).from(vouchers).where(eq(vouchers.id, id));

  if (!voucher) throw new ORPCError('NOT_FOUND', { message: 'No such voucher' });

  return voucher;
};

/** The voucher of a code, locked: it pays once. */
export const voucherByCode = async (tx: Tx, code: string) => {
  const [voucher] = await tx
    .select(columns)
    .from(vouchers)
    .where(and(eq(vouchers.code, code.trim().toUpperCase()), eq(vouchers.status, 'issued')))
    .for('update');

  return voucher;
};

const REFUSALS = {
  expired: 'The voucher has expired',
  others: 'The voucher is another customer’s',
  spent: 'The voucher is spent',
};

export type VoucherRefusal = keyof typeof REFUSALS;

/** Why a voucher does not pay for an order; null when it does. */
export const whyNotVoucher = async (
  tx: Tx,
  voucher: NonNullable<Awaited<ReturnType<typeof voucherByCode>>>,
  { customerId, orderId = '', clientKey = '' }: AskedFor & { customerId: string | null },
): Promise<VoucherRefusal | null> => {
  if (voucher.expiresAt && voucher.expiresAt <= new Date()) return 'expired';

  if (voucher.customerId && voucher.customerId !== customerId) return 'others';

  const others =
    (await tx.$count(
      orders,
      and(eq(orders.voucherId, voucher.id), holding, ne(orders.id, orderId)),
    )) +
    (await tx.$count(
      posHolds,
      and(eq(posHolds.voucherId, voucher.id), ne(posHolds.clientKey, clientKey)),
    ));

  return others > 0 ? 'spent' : null;
};

const refused = (message: string) => new ORPCError('VOUCHER_REFUSED', { status: 400, message });

export const voucherPayment = async (
  tx: Tx,
  {
    code,
    due,
    ...order
  }: { code: string; due: number; orderId: string; customerId: string | null },
) => {
  if (due === 0) return { voucherId: null, voucherAmount: 0 };

  const voucher = await voucherByCode(tx, code);

  if (!voucher) throw refused('No such voucher');

  const why = await whyNotVoucher(tx, voucher, order);

  if (why) throw refused(REFUSALS[why]);

  return { voucherId: voucher.id, voucherAmount: Math.min(voucher.amount, due) };
};

const list = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'List gift vouchers, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Voucher))
  .handler(async ({ input, context: { tx } }) => {
    const where = and(
      compileFilter(FILTER_FIELDS, input.filter),
      input.search ? ilike(vouchers.code, `%${escapeLike(input.search)}%`) : undefined,
    );

    const rows = await tx
      .select(withOrder)
      .from(vouchers)
      .where(where)
      .orderBy(desc(vouchers.createdAt), desc(vouchers.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(vouchers).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const get = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'Get one gift voucher and the order that spent it' })
  .input(z.object({ id: z.string() }))
  .output(Voucher)
  .handler(async ({ input, context: { tx } }) => voucherOf(tx, input.id));

const create = writes(PERMISSIONS.loyaltyManage)
  .route({ summary: 'Issue a gift voucher; with no code, one is made' })
  .errors(voucherErrors)
  .input(VoucherInput)
  .output(Voucher)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (input.customerId) await activeCustomerOf(tx, input.customerId);

    // A till takes a coupon or a voucher by its code alone.
    if ((await tx.$count(coupons, eq(coupons.code, input.code))) > 0) throw errors.CODE_TAKEN();

    const [created] = await tx
      .insert(vouchers)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .onConflictDoNothing({ target: [vouchers.orgId, vouchers.code] })
      .returning({ id: vouchers.id });

    if (!created) throw errors.CODE_TAKEN();

    return voucherOf(tx, created.id);
  });

const setStatus = writes(PERMISSIONS.loyaltyManage)
  .route({
    summary:
      'Void a gift voucher no order spent, or issue it again. Voided, it is off the till’s order that had it, for one a broken till left',
  })
  .errors(voucherErrors)
  .input(z.object({ id: z.string(), status: z.enum(VOUCHER_STATUSES) }))
  .output(Voucher)
  .handler(async ({ input, context: { tx }, errors }) => {
    if ((await voucherOf(tx, input.id)).orderId) throw errors.SPENT();

    await tx.update(vouchers).set({ status: input.status }).where(eq(vouchers.id, input.id));

    if (input.status === 'void')
      await tx.update(posHolds).set({ voucherId: null }).where(eq(posHolds.voucherId, input.id));

    return voucherOf(tx, input.id);
  });

export const voucherProcedures = { list, get, create, setStatus };
