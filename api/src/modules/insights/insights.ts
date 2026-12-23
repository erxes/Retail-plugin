import { and, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { insightDismissals } from '#/db/schema.ts';
import { TimeZone } from '#/days.ts';
import { scopeOf } from '#/modules/places/scope.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { analyticsProcedures } from './analytics.ts';
import { dismissedKey, Insight, SEVERITIES } from './schemas.ts';
import { creditInsights, sellingInsights } from './selling.ts';
import { stockInsights } from './stock.ts';

const DISMISS_DAYS = 7;

const DAY_MS = 86_400_000;

const list = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary: 'What needs a look now, worked out from sales, stock, credit and returns',
  })
  .input(z.object({ branchId: z.string().optional(), timeZone: TimeZone.default('UTC') }))
  .output(z.array(Insight))
  .handler(async ({ input: { branchId, timeZone }, context: { tx, member } }) => {
    const scope = await scopeOf(member, branchId);

    const found = [
      ...(await stockInsights(tx, member.orgId, timeZone, scope)),
      ...(member.can(PERMISSIONS.orderView) ? await sellingInsights(tx, scope) : []),
      ...(member.can(PERMISSIONS.creditView) && !branchId && scope.branchIds === null
        ? await creditInsights(tx)
        : []),
    ];

    const hidden = await tx
      .select({ key: insightDismissals.key })
      .from(insightDismissals)
      .where(
        and(eq(insightDismissals.userId, member.userId), gt(insightDismissals.until, new Date())),
      );

    const dismissed = new Map<string, number>();

    for (const row of hidden) {
      const { subject, level } = dismissedKey(row.key);

      dismissed.set(subject, Math.max(level, dismissed.get(subject) ?? -1));
    }

    const shown = (insight: Insight) => {
      const { subject, level } = dismissedKey(insight.key);

      return level > (dismissed.get(subject) ?? -1);
    };

    return found
      .filter(shown)
      .toSorted((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  });

const dismiss = writes(PERMISSIONS.stockView)
  .route({ summary: `Put an insight away for ${DISMISS_DAYS} days, for the member asking` })
  .input(z.object({ key: z.string().trim().min(1).max(300) }))
  .output(z.object({ key: z.string(), until: z.date() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const until = new Date(Date.now() + DISMISS_DAYS * DAY_MS);

    await tx
      .insert(insightDismissals)
      .values({ orgId: member.orgId, userId: member.userId, key: input.key, until })
      .onConflictDoUpdate({
        target: [insightDismissals.orgId, insightDismissals.userId, insightDismissals.key],
        set: { until },
      });

    return { key: input.key, until };
  });

export const insightProcedures = { list, dismiss, ...analyticsProcedures };
