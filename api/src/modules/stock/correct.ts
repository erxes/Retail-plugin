import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { checkReach } from '#/modules/places/access.ts';
import { callsCore, reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { documentWithLines } from './documents.ts';
import { documentDoc, sendDocument } from './moves.ts';
import { nextNumber } from './numbers.ts';
import { StockDocumentWithLines } from './schemas.ts';
import { queueStock, Shortage, shortageOf } from './send.ts';

// A posted receipt stays as it was posted. Setting it right is a correction document of its own:
// its number, the reason, who made it and when it was posted, and the change of each line.

const REFERENCE = 'retail.stock_document';

const { orgId: _orgId, ...columns } = getTableColumns(stockDocuments);

const correctErrors = {
  NOT_A_RECEIPT: { status: 409, message: 'Only a posted receipt is set right this way' },
  NOTHING_CHANGES: { status: 400, message: 'Every line is as the receipt has it already' },
  INSUFFICIENT_STOCK: {
    status: 409,
    message: 'Some of these goods are sold or held already: they cannot come off',
    data: z.object({ shortages: z.array(Shortage) }),
  },
};

const Id = z.string().trim().min(1).max(100);

const lotKey = (line: { productId: string; lotNumber: string | null }) =>
  `${line.productId}/${line.lotNumber ?? ''}`;

/** The corrections posted to a document, oldest first. */
const correctionsOf = async (tx: Tx, id: string) => {
  const rows = await tx
    .select({ id: stockDocuments.id })
    .from(stockDocuments)
    .where(
      and(
        eq(stockDocuments.kind, 'correction'),
        eq(stockDocuments.referenceType, REFERENCE),
        eq(stockDocuments.referenceId, id),
      ),
    )
    .orderBy(asc(stockDocuments.createdAt));

  return Promise.all(rows.map((row) => documentWithLines(tx, row.id)));
};

/** Each line of a receipt as its posted corrections leave it. */
const standing = (
  receipt: Awaited<ReturnType<typeof documentWithLines>>,
  corrections: Awaited<ReturnType<typeof correctionsOf>>,
) => {
  const now = new Map(receipt.lines.map((line) => [lotKey(line), line.quantity]));

  for (const correction of corrections.filter((one) => one.status === 'posted'))
    for (const line of correction.lines)
      now.set(lotKey(line), (now.get(lotKey(line)) ?? 0) + line.quantity);

  return now;
};

const correct = callsCore(PERMISSIONS.stockPost)
  .route({
    summary:
      'Set a posted receipt right: a correction document, posted at once, changes each named line to what it should have been. The receipt stays as posted; goods sold or held already cannot come off',
  })
  .errors(correctErrors)
  .input(
    z.object({
      id: Id,
      reason: z.string().trim().min(1).max(2000),
      lines: z
        .array(
          z.object({
            productId: Id,
            lotNumber: z
              .string()
              .trim()
              .max(100)
              .nullish()
              .transform((value) => value || null),
            quantity: z.number().min(0).max(1e9).multipleOf(0.001),
          }),
        )
        .min(1)
        .max(1000),
    }),
  )
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { member, inOrg }, errors }) => {
    const draft = await inOrg(async (tx) => {
      const [locked] = await tx
        .select(columns)
        .from(stockDocuments)
        .where(eq(stockDocuments.id, input.id))
        .for('update');

      if (!locked) throw new ORPCError('NOT_FOUND', { message: 'No such stock document' });

      if (locked.kind !== 'receipt' || locked.status !== 'posted') throw errors.NOT_A_RECEIPT();

      await checkReach(member, locked.branchId);

      const receipt = await documentWithLines(tx, input.id);
      const now = standing(receipt, await correctionsOf(tx, input.id));
      const ofReceipt = new Map(receipt.lines.map((line) => [lotKey(line), line]));

      const changes = input.lines.flatMap((line) => {
        const was = ofReceipt.get(lotKey(line));

        if (!was)
          throw new ORPCError('BAD_REQUEST', {
            message: 'A correction changes the receipt’s own lines',
          });

        const quantity = Math.round((line.quantity - (now.get(lotKey(line)) ?? 0)) * 1000) / 1000;

        return quantity === 0
          ? []
          : [
              {
                productId: line.productId,
                quantity,
                unitCost: was.unitCost,
                lotNumber: was.lotNumber,
                expiresAt: was.expiresAt,
              },
            ];
      });

      if (changes.length === 0) throw errors.NOTHING_CHANGES();

      const [made] = await tx
        .insert(stockDocuments)
        .values({
          orgId: member.orgId,
          number: await nextNumber(tx, member.orgId, 'correction'),
          kind: 'correction',
          status: 'posted',
          branchId: receipt.branchId,
          departmentId: receipt.departmentId,
          documentDate: new Date(),
          note: input.reason,
          referenceType: REFERENCE,
          referenceId: receipt.id,
          createdBy: member.userId,
          postedBy: member.userId,
          postedAt: new Date(),
        })
        .returning({ id: stockDocuments.id });

      if (!made) throw new ORPCError('INTERNAL_SERVER_ERROR');

      await tx.insert(stockLines).values(
        changes.map((line, position) => ({
          ...line,
          orgId: member.orgId,
          documentId: made.id,
          position,
        })),
      );

      const correction = await documentWithLines(tx, made.id);

      await queueStock(tx, member.orgId, documentDoc(correction));

      return correction;
    });

    try {
      await sendDocument(member.orgId, draft.id, true);
    } catch (error) {
      // Core kept nothing of it: the correction goes, and the receipt stands as it was.
      await inOrg((tx) => tx.delete(stockDocuments).where(eq(stockDocuments.id, draft.id)));

      const short = shortageOf(error, (productId) =>
        draft.lines
          .filter((line) => line.productId === productId)
          .reduce((sum, line) => sum + Math.abs(line.quantity), 0),
      );

      if (short) throw errors.INSUFFICIENT_STOCK({ data: { shortages: [short] } });

      throw error;
    }

    return draft;
  });

const corrections = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List the corrections posted to a receipt, oldest first' })
  .input(z.object({ id: Id }))
  .output(z.object({ items: z.array(StockDocumentWithLines) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const receipt = await documentWithLines(tx, input.id);

    await checkReach(member, receipt.branchId);

    return { items: await correctionsOf(tx, input.id) };
  });

export const correctionProcedures = { correct, corrections };
