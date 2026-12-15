import { ClientConfig, TillUser } from '@retail/api/pos-client';
import { asc } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { base } from '#/orpc.ts';
import { refreshStockQuietly } from '#/remainders/remainders.ts';
import { savePos, storedPos } from './stored.ts';

const PosId = z.object({ posId: z.string().min(1) });

const PosRow = createSelectSchema(poses).pick({ id: true, name: true, pulledAt: true });

const TillConfig = ClientConfig.extend({ users: z.array(TillUser.omit({ passwordHash: true })) });

/** What the till reads of a config: everything but the till users' password hashes. */
const forTill = ({ users, ...rest }: Awaited<ReturnType<typeof storedPos>>['config']) => ({
  ...rest,
  users: users.map(({ passwordHash: _hash, ...user }) => user),
});

/** The POSes this hub sells for. */
const list = base
  .output(z.array(PosRow))
  .handler(() =>
    db
      .select({ id: poses.id, name: poses.name, pulledAt: poses.pulledAt })
      .from(poses)
      .orderBy(asc(poses.name)),
  );

/** Sets the hub up for a POS with the token erxes showed for it. */
const fetch = base
  .input(z.object({ token: z.string().trim().min(8) }))
  .output(PosRow.omit({ pulledAt: true }))
  .handler(async ({ input }) => {
    const pulled = await savePos(input.token);

    await refreshStockQuietly(pulled.pos.id);

    return { id: pulled.pos.id, name: pulled.pos.name };
  });

/** A POS's config, as last pulled. */
const current = base
  .input(PosId)
  .output(TillConfig)
  .handler(async ({ input }) => forTill((await storedPos(input.posId)).config));

/** Pulls a POS's config again. */
const sync = base
  .input(PosId)
  .output(TillConfig)
  .handler(async ({ input }) => {
    const { token } = await storedPos(input.posId);

    return forTill(await savePos(token));
  });

export const configProcedures = { list, fetch, current, sync };
