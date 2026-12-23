import { ORPCError } from '@orpc/server';
import { ClientConfig } from '@retail/api/pos-client';
import { eq, getTableColumns } from 'drizzle-orm';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { configRevision, pullConfig } from './cloud.ts';

/**
 * Pulls the config and keeps it with the token, replacing what the hub had for that POS. Each
 * device reads it again once it sees the new `pulledAt` (`configs.list`).
 */
export const savePos = async (token: string) => {
  const pulled = await pullConfig(token);

  const row = {
    name: pulled.pos.name,
    token,
    config: pulled,
    revision: pulled.pos.configRevision,
    pulledAt: new Date(),
  };

  await db
    .insert(poses)
    .values({ id: pulled.pos.id, ...row })
    .onConflictDoUpdate({ target: poses.id, set: row });

  return pulled;
};

/**
 * Pulls each POS's config whose revision in erxes moved past the one the hub has: settings, menu,
 * prices, tables and till passwords saved in erxes reach the till with no one pressing Sync.
 */
export const pullChanged = async () => {
  const all = await db.select({ token: poses.token, revision: poses.revision }).from(poses);

  await Promise.all(
    all.map(async (pos) => {
      const { revision } = await configRevision(pos.token);

      if (revision !== pos.revision) await savePos(pos.token);
    }),
  );
};

/** Each POS's config as its last pull made it: every call reads it, and a whole catalog is in it. */
const read = new Map<string, { pulledAt: number; config: ClientConfig }>();

const { config: _config, ...posColumns } = getTableColumns(poses);

/**
 * The hub's POS with its config, or NOT_FOUND. A config an older hub kept, in a shape this one
 * can't read, is pulled again; offline, the till is told to sync once it is back.
 */
export const storedPos = async (posId: string) => {
  const [row] = await db.select(posColumns).from(poses).where(eq(poses.id, posId));

  if (!row) throw new ORPCError('NOT_FOUND', { message: 'This hub has no such POS' });

  const pulledAt = row.pulledAt.getTime();
  const known = read.get(posId);

  if (known?.pulledAt === pulledAt) return { ...row, config: known.config };

  const [kept] = await db.select({ config: poses.config }).from(poses).where(eq(poses.id, posId));
  const parsed = ClientConfig.safeParse(kept?.config);

  if (parsed.success) {
    read.set(posId, { pulledAt, config: parsed.data });

    return { ...row, config: parsed.data };
  }

  logger.warn({ posId, issues: parsed.error.issues }, 'the kept config is outdated: pulling again');

  const config = await savePos(row.token).catch((error: unknown) => {
    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message: 'Тохиргоо хуучирсан байна: интернэт холбогдсоны дараа Sync Config дарна уу',
      cause: error,
    });
  });

  return { ...row, name: config.pos.name, config };
};
