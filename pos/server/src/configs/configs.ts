import { ORPCError } from '@orpc/server';
import { ClientConfig, DeviceConnect, TillPos, TillUser } from '@retail/api/pos-client';
import { asc } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { isAdminOf, sessionOf } from '#/auth/sessions.ts';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { base, type Caller } from '#/orpc.ts';
import { connectDevice } from './connect.ts';
import { removePos } from './remove.ts';
import { savePos, storedPos } from './stored.ts';

const PosId = z.object({ posId: z.string().min(1) });

const PosRow = createSelectSchema(poses).pick({ id: true, name: true, pulledAt: true });

const TillConfig = ClientConfig.extend({
  pos: TillPos.extend({
    /** Whether deleting an order asks for a password, which the hub alone knows and checks. */
    orderPassword: z.boolean(),
  }),
  users: z.array(TillUser.omit({ passwordHash: true })),
});

/** What the till reads of a config: everything but its users' password hashes and the order password. */
const forTill = ({ pos, users, ...rest }: ClientConfig) => ({
  ...rest,
  pos: { ...pos, orderPassword: Boolean(pos.orderPassword) },
  users: users.map(({ passwordHash: _hash, ...user }) => user),
});

/** Refuses what only the device itself may do: opened from another one, this till is not that one's. */
const checkOnDevice = ({ onDevice }: Caller, message: string) => {
  if (!onDevice) throw new ORPCError('FORBIDDEN', { message });
};

/** From the store's other devices, what a POS sells by is read only by who is signed in to it there. */
const checkReader = async ({ onDevice, authorization }: Caller, posId: string) => {
  if (onDevice) return;

  const { pos } = await sessionOf(authorization);

  if (pos.id !== posId) throw new ORPCError('UNAUTHORIZED', { message: 'Нэвтэрнэ үү' });
};

/** The POSes this hub sells for. */
const list = base
  .output(z.array(PosRow))
  .handler(() =>
    db
      .select({ id: poses.id, name: poses.name, pulledAt: poses.pulledAt })
      .from(poses)
      .orderBy(asc(poses.name)),
  );

/** Connects this device to a POS as one of its tills, with the address and the code the web showed. */
const connect = base
  .input(z.object({ url: z.string().trim().min(1).max(500), code: DeviceConnect.shape.code }))
  .output(PosRow.omit({ pulledAt: true }))
  .handler(({ input, context }) => {
    checkOnDevice(context, 'Кассыг зөвхөн апп нь суусан төхөөрөмж дээрээс холбоно');

    return connectDevice(input, (posId) => isAdminOf(context.authorization, posId));
  });

/** Takes a POS off this device, once erxes has all of it (`remove.ts`). */
const remove = base
  .input(PosId)
  .output(PosRow.pick({ id: true }))
  .handler(({ input: { posId }, context }) => {
    checkOnDevice(context, 'Кассыг зөвхөн апп нь суусан төхөөрөмж дээрээс хасна');

    return removePos(posId, () => isAdminOf(context.authorization, posId));
  });

/** A POS's config, as last pulled. */
const current = base
  .input(PosId)
  .output(TillConfig)
  .handler(async ({ input: { posId }, context }) => {
    await checkReader(context, posId);

    return forTill((await storedPos(posId)).config);
  });

/** Pulls a POS's config again. */
const sync = base
  .input(PosId)
  .output(TillConfig)
  .handler(async ({ input: { posId }, context }) => {
    await checkReader(context, posId);

    return forTill(await savePos({ ...(await storedPos(posId)), posId }));
  });

export const configProcedures = { list, connect, remove, current, sync };
