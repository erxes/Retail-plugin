import { ORPCError } from '@orpc/server';
import { DeviceConnected, type DeviceConnect } from '@retail/api/pos-client';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '#/db/client.ts';
import { poses, thisDevice } from '#/db/schema.ts';
import { oneAtATime } from '#/db/turns.ts';
import { device } from '#/device.ts';
import { hashOf } from '#/hash.ts';
import { refreshStockQuietly } from '#/remainders/remainders.ts';
import { sendAgainQuietly } from '#/sync/push.ts';
import { callRetail } from './cloud.ts';
import { addPos } from './stored.ts';

const Address = z.url({ protocol: /^https?$/ });

/** The address as the hub keeps it: whole, http or https, with any path, without a slash at its end. */
const retailAddress = (typed: string) => {
  const address = Address.safeParse(typed);

  if (!address.success) {
    throw new ORPCError('BAD_REQUEST', { message: 'erxes-ийн хаяг буруу байна: дахин шалгана уу' });
  }

  const { origin, pathname } = new URL(address.data);

  return `${origin}${pathname}`.replace(/\/+$/, '');
};

/** The device's own name for itself, made the first time it is asked for. It never leaves the device. */
const ownKey = () =>
  db.transaction(async (tx) => {
    const [kept] = await tx.select().from(thisDevice);

    if (kept) return kept.key;

    const key = crypto.randomUUID();

    await tx.insert(thisDevice).values({ key });

    return key;
  });

/**
 * What the device calls itself at one address, the same each time: with it retail gives the device
 * its token again, so a code whose answer was lost can be sent once more. An address someone typed is
 * told one too, so each hears another: what one was told opens the till at no other.
 */
const deviceKey = async (retailUrl: string) => hashOf(`${await ownKey()} ${retailUrl}`);

/** Gives the device a token of its own at that retail for the code the web showed for a POS. */
const askToken = async (retailUrl: string, code: string) => {
  const { platform, model, version } = device();

  const body: z.input<typeof DeviceConnect> = {
    code,
    deviceKey: await deviceKey(retailUrl),
    platform,
    model,
    version,
  };

  return callRetail({ retailUrl, token: null }, '/connect', DeviceConnected, body).catch(
    (error: unknown) => {
      // Something answers there, but not as retail does.
      if (error instanceof ORPCError && error.code === 'BAD_GATEWAY') {
        throw new ORPCError('BAD_GATEWAY', {
          message: 'Энэ хаягаас erxes хариу өгсөнгүй: хаягаа шалгаад дахин оролдоно уу',
          cause: error,
        });
      }

      throw error;
    },
  );
};

/** Whether an admin of the POS is signed in on this device. */
type IsAdmin = (posId: string) => Promise<boolean>;

/**
 * Leaves a POS with the retail it is connected to, but for its admin: any address can say that it has
 * the POS, and would then get its sales and say who its admins are.
 */
const checkAddress = async (posId: string, retailUrl: string, isAdmin: IsAdmin) => {
  const [kept] = await db
    .select({ retailUrl: poses.retailUrl })
    .from(poses)
    .where(eq(poses.id, posId));

  if (!kept?.retailUrl || kept.retailUrl === retailUrl || (await isAdmin(posId))) return;

  throw new ORPCError('FORBIDDEN', {
    message: `Энэ касс ${kept.retailUrl} хаягт холбогдсон байна: өөр хаягт холбох бол кассын админ эхлээд нэвтэрнэ үү`,
  });
};

/**
 * The device is set up, or a POS taken off it, one at a time: each token takes the place of the one
 * before, so the last asked for must be the last kept.
 */
export const oneSetUp = oneAtATime();

/**
 * Sets the device up as one of a POS's tills. A POS it already had keeps its orders, has the new
 * token at once and sends what waited; should its config not come now, it has no revision left, so
 * the next check pulls it.
 */
export const connectDevice = (typed: { url: string; code: string }, isAdmin: IsAdmin) =>
  oneSetUp(async () => {
    const retailUrl = retailAddress(typed.url);
    const { token, posId } = await askToken(retailUrl, typed.code);
    const link = { posId, retailUrl, token };

    await checkAddress(posId, retailUrl, isAdmin);
    await db.update(poses).set({ retailUrl, token, revision: null }).where(eq(poses.id, posId));

    const { pos } = await addPos(link);

    await refreshStockQuietly(link);
    void sendAgainQuietly(link);

    return { id: posId, name: pos.name };
  });
