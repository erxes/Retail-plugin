import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { addDays, dayIn, hourIn, isoWeekday, LOCAL_ZONE, momentIn } from '#/days.ts';
import { b2bStores, type ORDER_KINDS, zones } from '#/db/schema.ts';
import type { OrderFields } from './schemas.ts';

const CUT_OFF_HOUR = 18;

const WEEK = 7;

export type OrderKind = (typeof ORDER_KINDS)[number];

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

/**
 * The first day a zone delivers (ISO weekdays; none: every day) that an order placed now still
 * makes, ordering by 18:00 the day before.
 */
const nextDeliveryDay = (days: number[], now = new Date()) => {
  const today = dayIn(now, LOCAL_ZONE);
  const first = addDays(today, hourIn(now, LOCAL_ZONE) < CUT_OFF_HOUR ? 1 : 2);
  const week = Array.from({ length: WEEK }, (_, step) => addDays(first, step));

  return week.find((day) => days.length === 0 || days.includes(isoWeekday(day))) ?? first;
};

/** A shop's next delivery day by its zone's days, and the moment it orders by to make it. */
export const nextDelivery = (days: number[], now = new Date()) => {
  const date = nextDeliveryDay(days, now);

  return { nextDeliveryDate: date, orderBy: momentIn(addDays(date, -1), CUT_OFF_HOUR, LOCAL_ZONE) };
};

const storeOfCompany = async (tx: Tx, companyId: string) => {
  const [store] = await tx
    .select({
      status: b2bStores.status,
      zoneId: b2bStores.zoneId,
      deliveryDays: zones.deliveryDays,
    })
    .from(b2bStores)
    .leftJoin(zones, eq(zones.id, b2bStores.zoneId))
    .where(eq(b2bStores.companyId, companyId));

  return store ?? null;
};

const transferOf = (input: OrderFields) => {
  if (!input.toBranchId) throw invalid('A transfer needs the place its goods go to');

  if (input.toBranchId === input.branchId) throw invalid('A transfer goes to another place');

  if (input.customerId || input.companyId || input.payment)
    throw invalid('A transfer has no buyer and no payment');

  if (input.couponCode || input.pointsSpent > 0) throw invalid('A transfer has no discounts');

  return {
    toBranchId: input.toBranchId,
    zoneId: null,
    payment: null,
    deliveryDate: input.deliveryDate ?? nextDeliveryDay([]),
  };
};

/** Where and how a draft goes: its destination, zone, delivery day and payment. */
export const deliveryOf = async (tx: Tx, kind: OrderKind, input: OrderFields) => {
  if (kind === 'transfer') return transferOf(input);

  if (input.toBranchId) throw invalid('Only a transfer goes to another place');

  if (input.payment === 'credit' && !input.companyId)
    throw invalid('Only a company buys on credit');

  const delivered = kind === 'rep' || kind === 'portal';
  const store = input.companyId ? await storeOfCompany(tx, input.companyId) : null;

  if (delivered && input.companyId && store?.status !== 'active')
    throw invalid('The shop is not an approved B2B store');

  return {
    toBranchId: null,
    zoneId: store?.zoneId ?? null,
    payment: input.payment ?? (delivered && input.companyId ? ('cod' as const) : null),
    deliveryDate:
      input.deliveryDate ?? (delivered ? nextDeliveryDay(store?.deliveryDays ?? []) : null),
  };
};
