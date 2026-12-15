import { createHash, randomBytes } from 'node:crypto';
import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { storedPos } from '#/configs/stored.ts';
import { db } from '#/db/client.ts';
import { sessions } from '#/db/schema.ts';
import { base } from '#/orpc.ts';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/** Signs a cashier in on a device; the device keeps the token and sends it as a Bearer. */
export const openSession = async (posId: string, userId: string) => {
  const token = randomBytes(32).toString('base64url');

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
const sessionOf = async (authorization: string | undefined) => {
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
    throw new ORPCError('UNAUTHORIZED', { message: 'Энэ POS-д нэвтрэх эрхгүй байна' });
  }

  return { pos, user };
};

/** A procedure for a signed-in cashier: `context.pos` and `context.user`. */
export const signedIn = base.use(async ({ context, next }) =>
  next({ context: await sessionOf(context.authorization) }),
);
