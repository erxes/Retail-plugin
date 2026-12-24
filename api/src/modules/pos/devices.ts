import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { posDevices } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkPosReach } from './pos.ts';

// The devices set up as a place's tills. Each asks for the config's revision every 30 s, which
// keeps when it was last seen and its app's version (`client/config.ts`).

// What stays here: the token's hash, and the device's own name for itself, which opens the till
// again together with the code it was set up with.
const {
  orgId: _orgId,
  tokenHash: _hash,
  deviceKey: _key,
  ...columns
} = getTableColumns(posDevices);

const Device = createSelectSchema(posDevices)
  .omit({ orgId: true, tokenHash: true, deviceKey: true })
  .extend({
    /** Seen in the last two minutes. */
    online: z.boolean(),
  });

const Id = z.string().trim().min(1).max(100);

const shown = {
  ...columns,
  online: sql<boolean>`${posDevices.disconnectedAt} is null and ${posDevices.lastSeenAt} > now() - interval '2 minutes'`,
};

const deviceFor = async (tx: Tx, id: string) => {
  const [found] = await tx.select(shown).from(posDevices).where(eq(posDevices.id, id));

  if (!found) throw new ORPCError('NOT_FOUND', { message: 'No such till' });

  return found;
};

const list = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({
    method: 'GET',
    summary: 'List a POS’s tills: what each runs on, its app’s version and when it was last seen',
  })
  .input(z.object({ posId: Id }))
  .output(z.object({ items: z.array(Device) }))
  .handler(async ({ input, context: { tx, member } }) => {
    await checkPosReach(tx, member, input.posId);

    return {
      items: await tx
        .select(shown)
        .from(posDevices)
        .where(eq(posDevices.posId, input.posId))
        .orderBy(asc(posDevices.number)),
    };
  });

const disconnect = writes(PERMISSIONS.settingsManage)
  .route({
    summary:
      'Disconnect a till: it keeps its sales to itself until it is set up again with a new code',
  })
  .input(z.object({ id: Id }))
  .output(Device)
  .handler(async ({ input, context: { tx, member } }) => {
    const device = await deviceFor(tx, input.id);

    await checkPosReach(tx, member, device.posId);
    await tx
      .update(posDevices)
      .set({ disconnectedAt: new Date() })
      .where(and(eq(posDevices.id, input.id), isNull(posDevices.disconnectedAt)));

    return deviceFor(tx, input.id);
  });

export const posDeviceProcedures = { list, disconnect };
