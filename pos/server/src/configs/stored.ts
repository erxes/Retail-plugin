import { ORPCError } from '@orpc/server';
import { ClientConfig } from '@retail/api/pos-client';
import { and, eq, getTableColumns, isNotNull } from 'drizzle-orm';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { configRevision, isDisconnected, type PosLink, pullConfig } from './cloud.ts';

/**
 * Each POS's config as its last pull made it: every call reads it, and a whole catalog is in it,
 * too much to read from the database again.
 */
const read = new Map<string, { pulledAt: number; config: ClientConfig }>();

/**
 * The POS's config as its retail has it now, as the hub keeps it. Another POS's is refused: an address
 * could name one POS as it is connected and send another's after.
 */
const pull = async ({ posId, retailUrl, token }: PosLink) => {
  const config = await pullConfig({ retailUrl, token });

  if (config.pos.id !== posId) {
    throw new ORPCError('BAD_GATEWAY', {
      message: 'erxes өөр кассын тохиргоо илгээсэн тул хүлээж авсангүй: менежертээ хэлнэ үү',
    });
  }

  return {
    name: config.pos.name,
    config,
    revision: config.pos.configRevision,
    pulledAt: new Date(),
  };
};

const remember = (posId: string, { config, pulledAt }: Awaited<ReturnType<typeof pull>>) => {
  read.set(posId, { pulledAt: pulledAt.getTime(), config });

  return config;
};

/** Adds a POS the device was connected to, or gives the one it has its new token and config. */
export const addPos = async (link: PosLink) => {
  const fresh = await pull(link);
  const row = { ...fresh, retailUrl: link.retailUrl, token: link.token };

  await db
    .insert(poses)
    .values({ id: link.posId, ...row })
    .onConflictDoUpdate({ target: poses.id, set: row });

  return remember(link.posId, fresh);
};

/**
 * Pulls the POS's config again, replacing what the hub had. Each device reads it again once it sees
 * the new `pulledAt` (`configs.list`). Connected again meanwhile, the POS has another token, and a
 * pull of its own; taken off the device, it doesn't come back.
 */
export const savePos = async (link: PosLink) => {
  const fresh = await pull(link);

  await db
    .update(poses)
    .set(fresh)
    .where(and(eq(poses.id, link.posId), eq(poses.token, link.token)));

  return remember(link.posId, fresh);
};

/** Drops what is remembered of a POS taken off the device. */
export const forgetPos = (posId: string) => read.delete(posId);

/**
 * The POSes with a retail to ask: one from before devices had tokens of their own has none until it
 * is connected again.
 */
export const connectedPoses = () =>
  db
    .select({
      posId: poses.id,
      retailUrl: poses.retailUrl,
      token: poses.token,
      revision: poses.revision,
    })
    .from(poses)
    .where(isNotNull(poses.retailUrl));

/**
 * Pulls the POS's config once its revision in erxes moved past the one the hub has: settings, menu,
 * prices, tables and till passwords saved in erxes reach the till with no one pressing Sync.
 */
export const pullChanged = async (pos: PosLink & { revision: number | null }) => {
  const { revision } = await configRevision(pos);

  if (revision !== pos.revision) await savePos(pos);
};

const { config: _config, ...posColumns } = getTableColumns(poses);

/**
 * The hub's POS with its config, or NOT_FOUND. A config an older hub kept, in a shape this one
 * can't read, is pulled again; offline, by the first call once the internet is back.
 */
export const storedPos = async (posId: string) => {
  const [row] = await db.select(posColumns).from(poses).where(eq(poses.id, posId));

  if (!row) throw new ORPCError('NOT_FOUND', { message: 'Энэ төхөөрөмжид ийм касс алга' });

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

  const config = await savePos({ ...row, posId }).catch((error: unknown) => {
    if (isDisconnected(error)) throw error;

    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message: 'Кассын тохиргоо хуучирсан байна: интернэтэд холбогдоход өөрөө шинэчлэгдэнэ',
      cause: error,
    });
  });

  return { ...row, name: config.pos.name, config };
};
