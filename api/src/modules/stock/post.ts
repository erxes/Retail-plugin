import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { inTurn } from '#/db/client.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { checkReach } from '#/modules/places/access.ts';
import { callsCore } from '#/orpc.ts';
import { lotsAt } from './core.ts';
import { documentErrors, documentWithLines, lockedDraft } from './documents.ts';
import { documentDoc, sendDocument } from './moves.ts';
import { StockDocumentWithLines } from './schemas.ts';
import { queueStock, Shortage, shortageOf } from './send.ts';

type Document = Awaited<ReturnType<typeof documentWithLines>>;

const postErrors = {
  ...documentErrors,
  EMPTY_DOCUMENT: { status: 400, message: 'Add a product before posting' },
  INSUFFICIENT_STOCK: {
    status: 409,
    message: 'Not enough stock in the branch',
    data: z.object({ shortages: z.array(Shortage) }),
  },
};

/**
 * What a count found there, per line, from core: a line with a lot counts that lot; one without
 * counts the product's goods in no lot the count lists, or all of them when it lists none.
 */
const systemQuantities = async (orgId: string, document: Document) => {
  const lots = await lotsAt(
    orgId,
    { branchId: document.branchId, departmentId: document.departmentId },
    document.lines.map((line) => line.productId),
  );

  return document.lines.map((line) => {
    const ofProduct = lots.filter((lot) => lot.productId === line.productId);

    if (line.lotNumber !== null)
      return {
        lineId: line.id,
        systemQuantity: ofProduct
          .filter((lot) => lot.lotNumber === line.lotNumber)
          .reduce((sum, lot) => sum + lot.count, 0),
      };

    const listed = new Set(
      document.lines
        .filter((other) => other.productId === line.productId && other.lotNumber !== null)
        .map((other) => other.lotNumber),
    );

    return {
      lineId: line.id,
      systemQuantity: ofProduct
        .filter((lot) => lot.lotNumber === null || !listed.has(lot.lotNumber))
        .reduce((sum, lot) => sum + lot.count, 0),
    };
  });
};

const asked = (document: Document) => (productId: string) =>
  document.lines
    .filter((line) => line.productId === productId)
    .reduce((sum, line) => sum + Math.abs(line.quantity), 0);

/** Sends a document again as it is saved, after a post that core took but retail didn't keep. */
const undo = (orgId: string, document: Document) =>
  sendDocument(orgId, document.id).catch((error: unknown) => {
    logger.warn({ err: error, orgId, ...documentDoc(document) }, 'stock waits for its job');
  });

const post = callsCore(PERMISSIONS.stockPost)
  .route({ summary: 'Post a draft stock document: core moves its goods' })
  .errors(postErrors)
  .input(z.object({ id: z.string() }))
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { member, inOrg }, errors }) => {
    const draft = await inOrg(async (tx) => {
      const locked = await lockedDraft(tx, input.id, () => errors.DOCUMENT_POSTED());

      await checkReach(member, locked.branchId, locked.toBranchId);

      const found = await documentWithLines(tx, input.id);

      if (found.lines.length === 0) throw errors.EMPTY_DOCUMENT();

      // Sends what is saved later on, whatever becomes of the post.
      await queueStock(tx, member.orgId, documentDoc(found));

      return found;
    });

    const counted = draft.kind === 'count' ? await systemQuantities(member.orgId, draft) : [];

    const posted = await inOrg(async (tx) => {
      await lockedDraft(tx, input.id, () => errors.DOCUMENT_POSTED());

      await inTurn(counted, ({ lineId, systemQuantity }) =>
        tx
          .update(stockLines)
          .set({ systemQuantity })
          .where(and(eq(stockLines.id, lineId), eq(stockLines.documentId, input.id))),
      );

      await tx
        .update(stockDocuments)
        .set({ status: 'posted', postedBy: member.userId, postedAt: new Date() })
        .where(eq(stockDocuments.id, input.id));

      return documentWithLines(tx, input.id);
    });

    try {
      await sendDocument(member.orgId, input.id, true);
    } catch (error) {
      await inOrg((tx) =>
        tx
          .update(stockDocuments)
          .set({ status: 'draft', postedBy: null, postedAt: null })
          .where(eq(stockDocuments.id, input.id)),
      );
      await undo(member.orgId, posted);

      const short = shortageOf(error, asked(posted));

      if (short) throw errors.INSUFFICIENT_STOCK({ data: { shortages: [short] } });

      throw error;
    }

    return posted;
  });

export const postProcedures = { post };
