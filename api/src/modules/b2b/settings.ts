import { getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { settings } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';

const {
  orgId: _orgId,
  id: _id,
  requireTwoPartyReceipt: _requireTwoPartyReceipt,
  ...columns
} = getTableColumns(settings);

const Settings = createSelectSchema(settings).omit({
  orgId: true,
  id: true,
  requireTwoPartyReceipt: true,
});

export const settingsOf = async (tx: Tx) => {
  const [saved] = await tx.select(columns).from(settings);

  return (
    saved ?? {
      blockOverdueCredit: true,
      creditAuditMode: false,
      spendPerPoint: 0,
      pointValue: 0,
      ebarimt: false,
      updatedBy: null,
      updatedAt: new Date(0),
    }
  );
};

const get = reads(
  PERMISSIONS.b2bView,
  PERMISSIONS.orderView,
  PERMISSIONS.loyaltyView,
  PERMISSIONS.settingsManage,
)
  .route({
    method: 'GET',
    summary: 'Get how B2B ordering, loyalty points and eBarimt receipts run',
  })
  .input(z.object({}))
  .output(Settings)
  .handler(async ({ context: { tx } }) => settingsOf(tx));

const set = writes(PERMISSIONS.settingsManage)
  .route({
    summary:
      'Change how B2B ordering, loyalty points and eBarimt receipts run; what is left out stays',
  })
  .input(
    z
      .object({
        blockOverdueCredit: z.boolean(),
        creditAuditMode: z.boolean(),
        spendPerPoint: z.number().int().min(0),
        pointValue: z.number().int().min(0),
        ebarimt: z.boolean(),
      })
      .partial(),
  )
  .output(Settings)
  .handler(async ({ input, context: { tx, member } }) => {
    const values = { ...input, updatedBy: member.userId };

    await tx
      .insert(settings)
      .values({ ...values, orgId: member.orgId })
      .onConflictDoUpdate({ target: settings.orgId, set: values });

    return settingsOf(tx);
  });

export const settingsProcedures = { get, set };
