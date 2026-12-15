import { createHash, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { db, type Tx } from '#/db/client.ts';
import { posTokens } from '#/db/schema.ts';

// A place's POS hub signs its requests with its POS's token; only the token's hash is kept, so a
// leaked database opens no till. A cashier signs in at the till with a till password, whose scrypt
// hash goes to the till with its config, so the till checks a sign-in itself, offline too.

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/** Gives the POS a new token and returns it; the one before stops working. */
export const issueToken = async (tx: Tx, orgId: string, posId: string) => {
  const token = `pos_${randomBytes(32).toString('base64url')}`;

  await tx.delete(posTokens).where(and(eq(posTokens.posOrgId, orgId), eq(posTokens.posId, posId)));
  await tx.insert(posTokens).values({ tokenHash: hashOf(token), posOrgId: orgId, posId });

  return token;
};

/** The organisation and POS a token opens, or null. Read before any organisation is known. */
export const posOfToken = async (token: string) => {
  const [row] = await db
    .select({ orgId: posTokens.posOrgId, posId: posTokens.posId })
    .from(posTokens)
    .where(eq(posTokens.tokenHash, hashOf(token)));

  return row ?? null;
};

const derive = promisify(scrypt);

/** `scrypt$<salt>$<key>`: what the till's own check reads (pos/server/src/auth). */
export const hashPassword = async (password: string) => {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32);

  if (!(key instanceof Buffer)) throw new Error('scrypt gave no key');

  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
};
