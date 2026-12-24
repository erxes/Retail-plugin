import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { pos } from '#/db/schema.ts';
import { stockPlaceOf } from '#/modules/places/places.ts';
import { freeAt } from '#/modules/stock/free.ts';
import { presentAt } from '#/modules/stock/present.ts';
import { notFound } from '../pos.ts';
import type { PosRef } from '../tokens.ts';
import type { PosRemainders } from './contract.ts';

/**
 * What is free of each product the till's place has, holds or awaits: the place's branch and
 * department, the same count its catalog and orders see; on hand less what open orders hold.
 */
export const placeRemainders = ({ orgId, posId }: PosRef) =>
  withOrg(orgId, async (tx): Promise<z.input<typeof PosRemainders>> => {
    const [settings] = await tx
      .select({ branchId: pos.branchId })
      .from(pos)
      .where(eq(pos.id, posId));

    if (!settings) throw notFound();

    const present = await presentAt(tx, orgId, [await stockPlaceOf(tx, settings.branchId)]);
    const freeOf = await freeAt(orgId, present);

    return {
      remainders: present.map((at) => ({ productId: at.productId, remainder: freeOf(at).free })),
    };
  });
