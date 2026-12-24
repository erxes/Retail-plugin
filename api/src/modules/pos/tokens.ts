import { createHash, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { posDevices } from '#/db/schema.ts';

// Each till signs its calls with a token of its own. The token names its organisation, so the till
// is read under row-level security, and only the token's hash is kept, so a leaked database opens
// no till. A cashier signs in at the till with a till password, whose scrypt hash goes to the till
// with its config, so the till checks a sign-in itself, offline too.

/** Which organisation, POS and till a token opens. */
export interface PosRef {
  orgId: string;
  posId: string;
  device: { id: string; number: number };
}

export const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

/** `pos_<organisation>.<random>` */
export const newToken = (orgId: string) => `pos_${orgId}.${randomBytes(32).toString('base64url')}`;

/** What a token opens; null for one unknown, or whose till a manager disconnected. */
export const tillOfToken = async (token: string): Promise<PosRef | null> => {
  const orgId = /^pos_(.+)\.[\w-]+$/.exec(token)?.[1];

  if (!orgId) return null;

  const [till] = await withOrg(orgId, (tx) =>
    tx
      .select({
        posId: posDevices.posId,
        device: { id: posDevices.id, number: posDevices.number },
      })
      .from(posDevices)
      .where(and(eq(posDevices.tokenHash, hashOf(token)), isNull(posDevices.disconnectedAt))),
  );

  return till ? { orgId, ...till } : null;
};

const derive = promisify(scrypt);

/** `scrypt$<salt>$<key>`: what the till's own check reads (pos/server/src/auth). */
export const hashPassword = async (password: string) => {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32);

  if (!(key instanceof Buffer)) throw new Error('scrypt gave no key');

  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
};
