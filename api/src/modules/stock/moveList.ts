import { passCoreError } from '@erxes/plugin-sdk';
import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import { orders, stockDocuments } from '#/db/schema.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { scopeOf, spotsOf } from '#/modules/places/scope.ts';
import { spotQuery } from './core.ts';
import { reads } from '#/orpc.ts';

const Move = z.object({
  id: z.string(),
  productId: z.string(),
  branchId: z.string().nullable(),
  quantity: z.number(),
  lotNumber: z.string().nullable(),
  expiresOn: z.string().nullable(),
  movedAt: z.date(),
  /** Which plugin's document moved the goods: `retail`, `accounting`. */
  source: z.string(),
  documentKind: z.string(),
  documentId: z.string(),
  /** Retail's number for its own documents and orders; null for another plugin's. */
  documentNumber: z.string().nullable(),
});

const moves = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary: 'List stock moves at a place, or at every place the member works at, newest first',
  })
  .input(
    z.object({
      productId: z.string().optional(),
      branchId: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(Move) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const scope = await scopeOf(member, input.branchId);
    const spots = scope.branchIds === null ? [undefined] : await spotsOf(tx, scope);

    const pages = await Promise.all(
      spots.map((spot) =>
        core
          .forOrg(member.orgId)
          .stockMoves.list({
            productId: input.productId,
            ...(spot ? spotQuery(spot) : {}),
            limit: input.limit,
          })
          .catch(passCoreError('stock')),
      ),
    );

    const found = pages
      .flatMap((page) => page.data)
      .filter((move) => move.count !== 0)
      .toSorted((one, other) => other.date.localeCompare(one.date))
      .slice(0, input.limit);

    const ids = [...new Set(found.map((move) => move.docId))];

    const numbers = new Map(
      ids.length
        ? [
            ...(await tx
              .select({ id: stockDocuments.id, number: stockDocuments.number })
              .from(stockDocuments)
              .where(inArray(stockDocuments.id, ids))),
            ...(await tx
              .select({ id: orders.id, number: orders.number })
              .from(orders)
              .where(inArray(orders.id, ids))),
          ].map((row) => [row.id, row.number])
        : [],
    );

    return {
      items: found.map((move) => ({
        id: move.id,
        productId: move.productId,
        branchId: move.branchId,
        quantity: move.count,
        lotNumber: move.lotNumber,
        expiresOn: move.expiresOn,
        movedAt: new Date(move.date),
        source: move.source,
        documentKind: move.docType,
        documentId: move.docId,
        documentNumber: move.source === 'retail' ? (numbers.get(move.docId) ?? null) : null,
      })),
    };
  });

export const moveListProcedures = { moves };
