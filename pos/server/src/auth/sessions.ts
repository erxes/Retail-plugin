import { bytesToHex, randomBytes } from '@noble/hashes/utils.js';
import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { storedPos } from '#/configs/stored.ts';
import { db } from '#/db/client.ts';
import { sessions } from '#/db/schema.ts';
import { hashOf } from '#/hash.ts';
import { base } from '#/orpc.ts';
import { isAdmin } from './roles.ts';

/** Signs a cashier in on a device; the device keeps the token and sends it as a Bearer. */
export const openSession = async (posId: string, userId: string) => {
  const token = bytesToHex(randomBytes(32));

  await db
    .insert(sessions)
    .values({ tokenHash: hashOf(token), posId, userId, createdAt: new Date() });

  return token;
};

export const closeSession = (token: string) =>
  db.delete(sessions).where(eq(sessions.tokenHash, hashOf(token)));

export const bearer = (authorization: string | undefined) =>
  authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : undefined;

/** The signed-in cashier and their POS, or UNAUTHORIZED. */
export const sessionOf = async (authorization: string | undefined) => {
  const token = bearer(authorization);

  const [session] = token
    ? await db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, hashOf(token)))
    : [];

  if (!session) throw new ORPCError('UNAUTHORIZED', { message: 'Нэвтэрнэ үү' });

  const pos = await storedPos(session.posId);
  const user = pos.config.users.find((candidate) => candidate.id === session.userId);

  // Removed from the POS, or its password taken away, at the last config pull.
  if (!user) {
    await db.delete(sessions).where(eq(sessions.tokenHash, session.tokenHash));
    throw new ORPCError('UNAUTHORIZED', { message: 'Энэ касст нэвтрэх эрхгүй байна' });
  }

  return { pos, user };
};

/** Whether the caller is signed in to the POS as one of its admins. */
export const isAdminOf = async (authorization: string | undefined, posId: string) => {
  const session = await sessionOf(authorization).catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === 'UNAUTHORIZED') return null;

    throw error;
  });

  return session?.pos.id === posId && isAdmin(session.pos.config, session.user.id);
};

/** A procedure for a signed-in cashier: `context.pos` and `context.user`. */
export const signedIn = base.use(async ({ context, next }) =>
  next({ context: await sessionOf(context.authorization) }),
);
