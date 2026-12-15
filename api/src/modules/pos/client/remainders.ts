import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { pos } from '#/db/schema.ts';
import { leavesOf } from '#/modules/places/leaves.ts';
import { freeAt } from '#/modules/stock/free.ts';
import { notFound } from '../pos.ts';
import type { PosRef } from './config.ts';
import type { PosRemainders } from './contract.ts';
import type { PosRemainderQuery } from './schemas.ts';

/**
 * What of each product is free where the till sells it: at its gate in a warehouse, else at the
 * place itself; on hand less what open orders hold.
 */
export const placeRemainders = (
  { orgId, posId }: PosRef,
  { productIds }: z.infer<typeof PosRemainderQuery>,
) =>
  withOrg(orgId, async (tx): Promise<z.input<typeof PosRemainders>> => {
    const [settings] = await tx
      .select({ branchId: pos.branchId })
      .from(pos)
      .where(eq(pos.id, posId));

    if (!settings) throw notFound();

    const leafOf = await leavesOf(tx, settings.branchId, productIds);
    const pairs = productIds.map((productId) => ({ branchId: leafOf(productId), productId }));
    const freeOf = await freeAt(tx, pairs, { referenceType: '', referenceId: '' });

    return {
      remainders: pairs.map((pair) => ({
        productId: pair.productId,
        remainder: freeOf(pair).free,
      })),
    };
  });
