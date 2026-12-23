import { passCoreError } from '@erxes/plugin-sdk';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';
import { allPages } from '#/paging.ts';
import { freeOf, stockRows } from './core.ts';
import { type At, atKey as keyOf } from './present.ts';
import type { StockDoc } from './send.ts';

/** What core holds for one of retail's documents now, by place: its reservations. */
const heldBy = async (orgId: string, doc: StockDoc) => {
  const moves = await allPages((cursor) =>
    core
      .forOrg(orgId)
      .stockMoves.list({ ...doc, source: PLUGIN, limit: 100, cursor })
      .catch(passCoreError('stock')),
  );

  const held = new Map<string, number>();

  for (const move of moves) {
    const key = keyOf({
      branchId: move.branchId,
      departmentId: move.departmentId,
      productId: move.productId,
    });

    held.set(key, (held.get(key) ?? 0) + move.soonOut);
  }

  return held;
};

/**
 * What is on hand and free of products at places, as core counts them: free is on hand less
 * what open documents hold and expired or held lots. A document's own holds count as its own.
 */
export const freeAt = async (orgId: string, ats: At[], own?: StockDoc) => {
  if (ats.length === 0) return () => ({ onHand: 0, free: 0 });

  const rows = await stockRows(
    orgId,
    ats.map((at) => at.productId),
  );

  const held = own ? await heldBy(orgId, own) : new Map<string, number>();

  const byPlace = new Map(
    rows.map((row) => [
      keyOf({
        branchId: row.branchId ?? null,
        departmentId: row.departmentId ?? null,
        productId: row.productId,
      }),
      row,
    ]),
  );

  return (at: At) => {
    const row = byPlace.get(keyOf(at));

    return {
      onHand: row?.remainder ?? 0,
      free: (row ? freeOf(row) : 0) + (held.get(keyOf(at)) ?? 0),
    };
  };
};
