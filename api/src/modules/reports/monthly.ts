import { z } from 'zod';
import { TimeZone } from '#/days.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { scopeOf } from '#/modules/places/scope.ts';
import { reads } from '#/orpc.ts';
import { movement } from './movement.ts';
import {
  issued,
  monthBefore,
  periodOf,
  received,
  shrinkage,
  topProducts,
  weeklyIssued,
} from './stock.ts';
import { storesIn, visitsIn, zoneStores } from './team.ts';

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'A month is YYYY-MM');

/** Units out: in all, at the till, on delivered orders, on other issues. */
const Issued = z.object({
  units: z.number(),
  pos: z.number(),
  deals: z.number(),
  manual: z.number(),
});

const MonthlyReport = z.object({
  month: z.string(),
  issued: Issued,
  previousIssued: z.number(),
  received: z.object({ value: z.number(), receipts: z.number() }),
  shrinkage: z.number(),
  weeks: z.array(z.object({ week: z.string(), units: z.number() })),
  products: z.array(z.object({ productId: z.string(), units: z.number() })),
  visits: z.object({ planned: z.number(), done: z.number(), missed: z.number() }).nullable(),
  stores: z
    .object({
      applied: z.number(),
      approved: z.number(),
      pending: z.number(),
      active: z.number(),
    })
    .nullable(),
  zones: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      storesActive: z.number(),
      storesTotal: z.number(),
    }),
  ),
});

const monthly = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary: 'A month’s report: stock out and in, losses, trend, top products',
  })
  .input(
    z.object({ month: Month, branchId: z.string().optional(), timeZone: TimeZone.default('UTC') }),
  )
  .output(MonthlyReport)
  .handler(async ({ input: { month, branchId, timeZone }, context: { tx, member } }) => {
    const scope = await scopeOf(member, branchId);

    const period = periodOf(month, timeZone);
    const b2b = member.can(PERMISSIONS.b2bView);

    return {
      month,
      issued: await issued(tx, period, timeZone, scope),
      previousIssued: (await issued(tx, periodOf(monthBefore(month), timeZone), timeZone, scope))
        .units,
      received: await received(tx, period, scope),
      shrinkage: await shrinkage(tx, period, timeZone, scope),
      weeks: await weeklyIssued(tx, month, timeZone, scope),
      products: await topProducts(tx, period, timeZone, scope),
      visits: member.can(PERMISSIONS.visitView) ? await visitsIn(tx, period) : null,
      stores: b2b ? await storesIn(tx, period) : null,
      zones: b2b ? await zoneStores(tx) : [],
    };
  });

export const reportProcedures = { monthly, movement };
