import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { posCovers } from '#/db/schema.ts';
import type { PosRef } from '../tokens.ts';
import type { PushCover, ReopenedAck } from './schemas.ts';

// A cashier's cash-up comes to retail once confirmed at the till. The office can send one back to
// be counted again (`sentBackAt`): the till it was counted at asks which, opens them again, and says
// so. No other till of the place hears of it: it would say it dealt with a cash-up it never had.

/** The cash-up as the till sent it; sent again, it replaces the one before and is no longer sent back. */
export const saveCover = (
  { orgId, posId, device }: PosRef,
  { id: hubId, ...fields }: z.infer<typeof PushCover>,
) =>
  withOrg(orgId, async (tx) => {
    const row = { ...fields, deviceId: device.id, sentBackAt: null, sentBackBy: null };

    const [saved] = await tx
      .insert(posCovers)
      .values({ ...row, orgId, posId, hubId })
      .onConflictDoUpdate({ target: [posCovers.orgId, posCovers.posId, posCovers.hubId], set: row })
      .returning({ id: posCovers.id });

    if (!saved) throw new Error(`Cash-up ${hubId} was not saved`);

    return { id: saved.id };
  });

/** The till's cash-ups the office sent back, by the hub's ids. */
export const reopenedCovers = ({ orgId, device }: PosRef) =>
  withOrg(orgId, async (tx) => {
    const sentBack = await tx
      .select({ hubId: posCovers.hubId })
      .from(posCovers)
      .where(and(eq(posCovers.deviceId, device.id), isNotNull(posCovers.sentBackAt)));

    return { ids: sentBack.map((one) => one.hubId) };
  });

/** The hub opened these again: they wait for the cashier to confirm them once more. */
export const settleReopened = ({ orgId, device }: PosRef, { ids }: z.infer<typeof ReopenedAck>) =>
  withOrg(orgId, async (tx) => {
    if (ids.length > 0) {
      await tx
        .update(posCovers)
        .set({ status: 'reconf', sentBackAt: null })
        .where(and(eq(posCovers.deviceId, device.id), inArray(posCovers.hubId, ids)));
    }

    return { ok: true };
  });
