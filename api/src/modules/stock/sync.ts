import type { PluginJobDelivery } from '@erxes/core-contract';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { stockMoves } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { quantitySum, valueSum } from './ledger.ts';

const Payload = z.object({ documentId: z.string() });

const BATCH = 1000;

export const syncStock = async (job: PluginJobDelivery) => {
  const { documentId } = Payload.parse(job.payload);

  const rows = await withOrg(job.orgId, (tx) => {
    const touched = tx
      .selectDistinct({ pair: sql`(${stockMoves.productId}, ${stockMoves.branchId})` })
      .from(stockMoves)
      .where(eq(stockMoves.documentId, documentId));

    return tx
      .select({
        productId: stockMoves.productId,
        branchId: stockMoves.branchId,
        remainder: quantitySum,
        cost: valueSum,
      })
      .from(stockMoves)
      .where(inArray(sql`(${stockMoves.productId}, ${stockMoves.branchId})`, touched))
      .groupBy(stockMoves.productId, stockMoves.branchId);
  });

  const byBranch = Map.groupBy(rows, (row) => row.branchId);

  await Promise.all(
    [...byBranch].flatMap(([branchId, items]) =>
      Array.from({ length: Math.ceil(items.length / BATCH) }, (_, page) =>
        core.forOrg(job.orgId).productInventories.set({
          branchId,
          items: items
            .slice(page * BATCH, (page + 1) * BATCH)
            .map(({ productId, remainder, cost }) => ({ productId, remainder, cost })),
        }),
      ),
    ),
  );

  logger.info({ orgId: job.orgId, documentId, products: rows.length }, 'stock copied to core');
};
