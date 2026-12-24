import { ORPCError } from '@orpc/server';
import { and, eq, sql } from 'drizzle-orm';
import { rateLimit } from 'express-rate-limit';
import type { z } from 'zod';
import { db, withOrg } from '#/db/client.ts';
import { pos, posDevices, posSetupCodes } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import type { DeviceConnect, DeviceConnected } from '../client/contract.ts';
import { hashOf, newToken } from '../tokens.ts';
import { codeFrom } from './codes.ts';

// A device becomes one of a place's tills by the code a manager made for it. The till shows a
// refusal as it comes, so each one says in Mongolian what to do next.

const refused = (message: string) => new ORPCError('BAD_REQUEST', { message });

const UNKNOWN = 'Ийм код алга байна: кодоо шалгаад дахин бичих эсвэл менежерээс шинэ код авна уу';

/** How long an address that sent too many wrong codes waits. */
const WAIT_MINUTES = 15;

/** Holds back an address that guesses codes; one that connects its device is never counted. */
export const guessLimit = () =>
  rateLimit({
    windowMs: WAIT_MINUTES * 60_000,
    limit: 20,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 400,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      message: `Кодыг олон удаа буруу бичсэн байна: ${WAIT_MINUTES} минутын дараа дахин оролдоно уу`,
    },
    logger,
  });

type SetupCode = typeof posSetupCodes.$inferSelect;

/** Which POS a code is for, read before any organisation is known. */
const posOfCode = async (codeHash: string) => {
  const [found] = await db
    .select({ orgId: posSetupCodes.posOrgId, posId: posSetupCodes.posId })
    .from(posSetupCodes)
    .where(eq(posSetupCodes.codeHash, codeHash));

  if (!found) throw refused(UNKNOWN);

  return found;
};

/**
 * Refuses a code that ran out or set up another device. The device it set up may send it again,
 * when the answer to it was lost, until a manager disconnects that device.
 */
const checkCode = (
  setup: SetupCode,
  deviceKey: string,
  known: { disconnectedAt: Date | null } | undefined,
) => {
  if (setup.expiresAt <= new Date())
    throw refused('Кодын хугацаа (24 цаг) дууссан байна: менежерээс шинэ код авна уу');

  if (setup.usedBy && setup.usedBy !== deviceKey)
    throw refused('Энэ кодоор өөр төхөөрөмж холбогдсон байна: менежерээс шинэ код авна уу');

  if (setup.usedBy && known?.disconnectedAt)
    throw refused('Энэ төхөөрөмжийг салгасан байна: менежерээс шинэ код авна уу');
};

/**
 * Sets a device up as one of the POS's tills and answers with its new token. A device the POS
 * knows comes back as the same till, whatever code it used; any other gets the next number.
 */
export const connectDevice = async ({
  code: typed,
  ...device
}: z.infer<typeof DeviceConnect>): Promise<z.infer<typeof DeviceConnected>> => {
  const code = codeFrom(typed);

  if (!code) throw refused(UNKNOWN);

  const codeHash = hashOf(code);
  const { orgId, posId } = await posOfCode(codeHash);
  const token = newToken(orgId);

  const till = await withOrg(orgId, async (tx) => {
    // The devices of one POS connect in turn: no two take one number, or one code.
    await tx.select({ id: pos.id }).from(pos).where(eq(pos.id, posId)).for('update');

    const [setup] = await tx
      .select()
      .from(posSetupCodes)
      .where(eq(posSetupCodes.codeHash, codeHash));

    if (!setup) throw refused(UNKNOWN);

    const [known] = await tx
      .select({ disconnectedAt: posDevices.disconnectedAt })
      .from(posDevices)
      .where(and(eq(posDevices.posId, posId), eq(posDevices.deviceKey, device.deviceKey)));

    checkCode(setup, device.deviceKey, known);

    const now = sql`now()`;

    const connected = {
      ...device,
      tokenHash: hashOf(token),
      createdBy: setup.createdBy,
      connectedAt: now,
      lastSeenAt: now,
      disconnectedAt: null,
    };

    const [saved] = await tx
      .insert(posDevices)
      .values({
        ...connected,
        orgId,
        posId,
        number: sql`(select coalesce(max(${posDevices.number}), 0) + 1 from ${posDevices} where ${eq(posDevices.posId, posId)})`,
      })
      .onConflictDoUpdate({
        target: [posDevices.orgId, posDevices.posId, posDevices.deviceKey],
        set: connected,
      })
      .returning({ deviceId: posDevices.id, number: posDevices.number });

    await tx
      .update(posSetupCodes)
      .set({ usedBy: device.deviceKey })
      .where(eq(posSetupCodes.codeHash, codeHash));

    return saved;
  });

  logger.info({ orgId, posId, ...till, platform: device.platform }, 'a till was connected');

  return { token, posId };
};
