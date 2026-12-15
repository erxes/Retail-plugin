import { escapeLike } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { count, desc, eq, getTableColumns, ilike, or, sql, sum } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { customers, ORDER_KEPT, ORDER_SHIPPED, pointMoves, returns } from '#/db/schema.ts';
import { settingsOf } from '#/modules/b2b/settings.ts';
import { customerOf } from '#/modules/contacts/customers.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...moveColumns } = getTableColumns(pointMoves);

const PointMove = createSelectSchema(pointMoves).omit({ orgId: true });

const lockPoints = (tx: Tx, customerId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`retail_points:${customerId}`}))`);

const balanceOf = async (tx: Tx, customerId: string) => {
  const [row] = await tx
    .select({ balance: sum(pointMoves.points).mapWith(Number) })
    .from(pointMoves)
    .where(eq(pointMoves.customerId, customerId));

  return row?.balance ?? 0;
};

const refused = (message: string) => new ORPCError('POINTS_REFUSED', { status: 400, message });

export const pointsDiscount = async (tx: Tx, points: number) => {
  if (points === 0) return 0;

  const { pointValue } = await settingsOf(tx);

  if (pointValue === 0) throw refused('Points are not spent here: set what a point is worth');

  return points * pointValue;
};

export interface PointsOrder {
  id: string;
  status: string;
  customerId: string | null;
  pointsSpent: number;
  total: number;
  createdBy: string;
}

export const settlePoints = async (tx: Tx, orgId: string, order: PointsOrder) => {
  await tx.delete(pointMoves).where(eq(pointMoves.orderId, order.id));

  const holds = ORDER_KEPT.some((status) => status === order.status);

  if (!order.customerId || !holds) {
    if (order.pointsSpent > 0 && !order.customerId) throw refused('Points need a customer');

    return;
  }

  const { customerId } = order;

  await lockPoints(tx, customerId);

  if (order.pointsSpent > (await balanceOf(tx, customerId)))
    throw refused('The customer has fewer points');

  const { spendPerPoint } = await settingsOf(tx);

  const earned =
    ORDER_SHIPPED.some((status) => status === order.status) && spendPerPoint > 0
      ? Math.floor(order.total / spendPerPoint)
      : 0;

  const base = { orgId, customerId, orderId: order.id, createdBy: order.createdBy };

  const moves = [
    ...(order.pointsSpent > 0
      ? [{ ...base, reason: 'spent' as const, points: -order.pointsSpent }]
      : []),
    ...(earned > 0 ? [{ ...base, reason: 'earned' as const, points: earned }] : []),
  ];

  if (moves.length > 0) await tx.insert(pointMoves).values(moves);
};

export interface PointsReturn {
  returnId: string;
  number: string;
  orderId: string;
  customerId: string;
  subtotal: number;
  pointsSpent: number;
  returned: number;
  userId: string;
}

export const takeBackPoints = async (tx: Tx, orgId: string, input: PointsReturn) => {
  await lockPoints(tx, input.customerId);

  const [row] = await tx
    .select({
      earned:
        sql`coalesce(sum(${pointMoves.points}) filter (where ${pointMoves.reason} = 'earned' and ${pointMoves.orderId} = ${input.orderId}), 0)`.mapWith(
          Number,
        ),
      settled:
        sql`coalesce(sum(${pointMoves.points}) filter (where ${pointMoves.reason} = 'returned' and ${pointMoves.returnId} in (select ${returns.id} from ${returns} where ${returns.orderId} = ${input.orderId})), 0)`.mapWith(
          Number,
        ),
    })
    .from(pointMoves)
    .where(eq(pointMoves.customerId, input.customerId));

  const { earned = 0, settled = 0 } = row ?? {};

  const keptOf = (points: number) =>
    input.subtotal > 0
      ? Math.floor((points * Math.max(0, input.subtotal - input.returned)) / input.subtotal)
      : 0;

  const owed = input.pointsSpent - keptOf(input.pointsSpent) - (earned - keptOf(earned));
  const points = owed - settled;

  if (points === 0) return 0;

  await tx.insert(pointMoves).values({
    orgId,
    customerId: input.customerId,
    returnId: input.returnId,
    reason: 'returned',
    points,
    note: input.number,
    createdBy: input.userId,
  });

  return -points;
};

const Member = z.object({
  customerId: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  primaryPhone: z.string().nullable(),
  balance: z.number(),
  earned: z.number(),
  spent: z.number(),
  lastMovedAt: z.date(),
});

const members = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'List customers with points, the most points first' })
  .input(z.object({ search: z.string().trim().max(200).optional(), ...PageInput }))
  .output(pageOf(Member))
  .handler(async ({ input, context: { tx } }) => {
    const like = input.search ? `%${escapeLike(input.search)}%` : undefined;

    const where = like
      ? or(
          ilike(customers.firstName, like),
          ilike(customers.lastName, like),
          ilike(customers.primaryPhone, like),
        )
      : undefined;

    const balance = sum(pointMoves.points).mapWith(Number);

    const rows = await tx
      .select({
        customerId: customers.id,
        firstName: customers.firstName,
        lastName: customers.lastName,
        primaryPhone: customers.primaryPhone,
        balance,
        earned:
          sql`coalesce(sum(${pointMoves.points}) filter (where ${pointMoves.points} > 0), 0)`.mapWith(
            Number,
          ),
        spent:
          sql`coalesce(-sum(${pointMoves.points}) filter (where ${pointMoves.points} < 0), 0)`.mapWith(
            Number,
          ),
        lastMovedAt: sql<Date>`max(${pointMoves.createdAt})`.mapWith(pointMoves.createdAt),
      })
      .from(pointMoves)
      .innerJoin(customers, eq(customers.id, pointMoves.customerId))
      .where(where)
      .groupBy(customers.id)
      .orderBy(desc(balance), desc(customers.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx
      .select({ value: count(sql`distinct ${pointMoves.customerId}`) })
      .from(pointMoves)
      .innerJoin(customers, eq(customers.id, pointMoves.customerId))
      .where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const balance = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'Get a customer’s points and what one is worth' })
  .input(z.object({ customerId: z.string() }))
  .output(z.object({ balance: z.number(), pointValue: z.number() }))
  .handler(async ({ input, context: { tx } }) => ({
    balance: await balanceOf(tx, input.customerId),
    pointValue: (await settingsOf(tx)).pointValue,
  }));

const moves = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'List a customer’s point moves, the newest first' })
  .input(z.object({ customerId: z.string(), ...PageInput }))
  .output(pageOf(PointMove))
  .handler(async ({ input, context: { tx } }) => {
    const where = eq(pointMoves.customerId, input.customerId);

    const rows = await tx
      .select(moveColumns)
      .from(pointMoves)
      .where(where)
      .orderBy(desc(pointMoves.createdAt), desc(pointMoves.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    return paged(rows, input, await tx.$count(pointMoves, where));
  });

const adjust = writes(PERMISSIONS.loyaltyManage)
  .route({ summary: 'Give or take a customer’s points by hand, with why' })
  .input(
    z.object({
      customerId: z.string(),
      points: z
        .number()
        .int()
        .refine((points) => points !== 0, { message: 'Give or take at least one point' }),
      note: z.string().trim().min(1).max(500),
    }),
  )
  .output(z.object({ balance: z.number() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await customerOf(tx, input.customerId);
    await lockPoints(tx, input.customerId);

    if ((await balanceOf(tx, input.customerId)) + input.points < 0)
      throw refused('The customer has fewer points');

    await tx.insert(pointMoves).values({
      ...input,
      orgId: member.orgId,
      reason: 'adjusted',
      createdBy: member.userId,
    });

    return { balance: await balanceOf(tx, input.customerId) };
  });

const rules = reads(PERMISSIONS.loyaltyView)
  .route({ method: 'GET', summary: 'Get how customers earn points and what one is worth' })
  .input(z.object({}))
  .output(z.object({ spendPerPoint: z.number(), pointValue: z.number() }))
  .handler(async ({ context: { tx } }) => {
    const { spendPerPoint, pointValue } = await settingsOf(tx);

    return { spendPerPoint, pointValue };
  });

export const pointProcedures = { members, balance, moves, adjust, rules };
