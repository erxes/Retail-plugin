import type { StockDocumentInput, StockMoveLine } from '@erxes/core-contract';
import { coreAnswered, enqueueJob, passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { logger } from '#/logger.ts';

// Core keeps retail's stock: every record that moves goods (an order, a stock document) is one
// core stock document, sent whole each time with a version that only grows.

export const STOCK_JOB = 'stock.send';

/** How long the job waits before it sends again what the commit could not. */
const RETRY_AFTER_MS = 60_000;

/** A record's stock document in core: its kind (`rep_order`, `receipt`) and its id. */
export const StockDoc = z.object({ docType: z.string().min(1).max(60), docId: z.string().min(1) });

export type StockDoc = z.infer<typeof StockDoc>;

/** What a record moves now, every line, as core takes it. */
export interface Moves {
  lines: StockMoveLine[];
  date: Date;
}

/** The record's stock goes to core after its transaction commits; the job sends it again if not. */
export const queueStock = (tx: Tx, orgId: string, doc: StockDoc) =>
  enqueueJob(tx, {
    orgId,
    name: STOCK_JOB,
    payload: doc,
    runAt: new Date(Date.now() + RETRY_AFTER_MS),
    dedupeKey: `${doc.docType}:${doc.docId}`,
  });

const Version = z.array(z.object({ version: z.coerce.number().int() })).length(1);

/** The database clock in microseconds, read with the rows it versions: a later read is newer. */
export const clockVersion = async (tx: Tx) => {
  const { rows } = await tx.execute(
    sql`select (extract(epoch from clock_timestamp()) * 1000000)::bigint as version`,
  );

  return Version.parse(rows)[0]?.version ?? 0;
};

/** Sends a document's moves to core: they replace what it moved before. */
export const replaceStock = (
  orgId: string,
  input: Omit<z.input<typeof StockDocumentInput>, 'date'> & { date: Date },
) =>
  core
    .forOrg(orgId)
    .stockMoves.replace({ ...input, date: input.date.toISOString() })
    .catch(passCoreError('stock'));

export const Shortage = z.object({
  productId: z.string(),
  available: z.number(),
  requested: z.number(),
});

const Refused = z.object({ productId: z.string(), remainder: z.number() });

/**
 * Core's 409 INSUFFICIENT_STOCK as retail's shortage: the product, what there was and what the
 * document asked of it; anything else as it came.
 */
export const shortageOf = (error: unknown, asked: (productId: string) => number) => {
  if (!(error instanceof ORPCError) || error.code !== 'INSUFFICIENT_STOCK') return undefined;

  const refused = Refused.safeParse(error.data);

  return refused.success
    ? {
        productId: refused.data.productId,
        available: refused.data.remainder,
        requested: asked(refused.data.productId),
      }
    : undefined;
};

/** Logs a send that failed after its record was saved: the job sends it again. */
export const sendLater = (send: () => Promise<unknown>, doc: StockDoc & { orgId: string }) => () =>
  send().then(
    () => undefined,
    (error: unknown) => {
      logger.warn(
        { err: error, ...doc, answered: coreAnswered(error) },
        'stock waits for its job to reach core',
      );
    },
  );
