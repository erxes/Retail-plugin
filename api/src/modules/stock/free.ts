import { and, type Column, inArray, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { stockMoves, stockReservations } from '#/db/schema.ts';
import { quantitySum } from './ledger.ts';
import type { Reference } from './referenced.ts';

interface At {
  branchId: string;
  productId: string;
}

const keyOf = ({ branchId, productId }: At) => `${branchId}/${productId}`;

const pairsIn = (branchId: Column, productId: Column, pairs: At[]) =>
  inArray(
    sql`(${branchId}, ${productId})`,
    pairs.map((pair) => sql`(${pair.branchId}, ${pair.productId})`),
  );

/**
 * What is on hand and free (on hand less what open orders hold) of products at branches,
 * leaving out one record's own holds.
 */
export const freeAt = async (tx: Tx, pairs: At[], except: Reference) => {
  if (pairs.length === 0) return () => ({ onHand: 0, free: 0 });

  const onHand = await tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      quantity: quantitySum,
    })
    .from(stockMoves)
    .where(pairsIn(stockMoves.branchId, stockMoves.productId, pairs))
    .groupBy(stockMoves.branchId, stockMoves.productId);

  const held = await tx
    .select({
      branchId: stockReservations.branchId,
      productId: stockReservations.productId,
      quantity: sql`coalesce(sum(${stockReservations.quantity}), 0)`.mapWith(Number),
    })
    .from(stockReservations)
    .where(
      and(
        pairsIn(stockReservations.branchId, stockReservations.productId, pairs),
        sql`not (${stockReservations.referenceType} = ${except.referenceType} and ${stockReservations.referenceId} = ${except.referenceId})`,
      ),
    )
    .groupBy(stockReservations.branchId, stockReservations.productId);

  const onHandOf = new Map(onHand.map((row) => [keyOf(row), row.quantity]));
  const heldOf = new Map(held.map((row) => [keyOf(row), row.quantity]));

  return (at: At) => {
    const quantity = onHandOf.get(keyOf(at)) ?? 0;

    return { onHand: quantity, free: quantity - (heldOf.get(keyOf(at)) ?? 0) };
  };
};
