import { enqueueJob } from '@erxes/plugin-sdk';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { stockDocuments, stockLines, stockMoves } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { documentErrors, documentWithLines, lockedDraft } from './documents.ts';
import { stockOf } from './ledger.ts';
import { planPosting, type Plan } from './posting.ts';
import { Shortage, StockDocumentWithLines } from './schemas.ts';

export const SYNC_JOB = 'stock.sync';

type Draft = Awaited<ReturnType<typeof documentWithLines>>;

export const lockLedger = (tx: Tx, orgId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`retail_stock:${orgId}`}))`);

export const planOf = async (tx: Tx, draft: Draft) =>
  planPosting(
    draft,
    draft.lines,
    await stockOf(
      tx,
      draft.branchId,
      draft.lines.map((line) => line.productId),
    ),
  );

export const writePosting = async (
  tx: Tx,
  { orgId, userId }: { orgId: string; userId: string },
  draft: Draft,
  plan: Plan,
) => {
  await Promise.all(
    plan.counted.map(({ lineId, systemQuantity }) =>
      tx.update(stockLines).set({ systemQuantity }).where(eq(stockLines.id, lineId)),
    ),
  );

  if (plan.moves.length > 0)
    await tx.insert(stockMoves).values(
      plan.moves.map((move) => ({
        ...move,
        orgId,
        documentId: draft.id,
        movedAt: draft.documentDate,
      })),
    );

  await tx
    .update(stockDocuments)
    .set({ status: 'posted', postedBy: userId, postedAt: new Date() })
    .where(eq(stockDocuments.id, draft.id));
  await enqueueJob(tx, {
    orgId,
    name: SYNC_JOB,
    payload: { documentId: draft.id },
    dedupeKey: draft.id,
  });
};

const postErrors = {
  ...documentErrors,
  EMPTY_DOCUMENT: { status: 400, message: 'Add a product before posting' },
  INSUFFICIENT_STOCK: {
    status: 409,
    message: 'Not enough stock in the branch',
    data: z.object({ shortages: z.array(Shortage) }),
  },
};

const post = writes(PERMISSIONS.stockPost)
  .route({ summary: 'Post a draft stock document: its lines enter the ledger' })
  .errors(postErrors)
  .input(z.object({ id: z.string() }))
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    await lockLedger(tx, member.orgId);
    await lockedDraft(tx, input.id, () => errors.DOCUMENT_POSTED());

    const draft = await documentWithLines(tx, input.id);

    if (draft.lines.length === 0) throw errors.EMPTY_DOCUMENT();

    const plan = await planOf(tx, draft);

    if (plan.shortages.length > 0)
      throw errors.INSUFFICIENT_STOCK({ data: { shortages: plan.shortages } });

    await writePosting(tx, member, draft, plan);

    return documentWithLines(tx, draft.id);
  });

export const postProcedures = { post };
