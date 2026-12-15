import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { stockMoves } from '#/db/schema.ts';

export interface Balance {
  quantity: number;
  value: number;
}

export interface Lot {
  lotNumber: string;
  expiresAt: Date | null;
  quantity: number;
}

export const quantitySum = sql`coalesce(sum(${stockMoves.quantity}), 0)`.mapWith(Number);

export const valueSum =
  sql`round(coalesce(sum(${stockMoves.quantity} * ${stockMoves.unitCost}), 0), 2)`.mapWith(Number);

const balancesOf = async (tx: Tx, branchId: string, productIds: string[]) => {
  const rows = await tx
    .select({ productId: stockMoves.productId, quantity: quantitySum, value: valueSum })
    .from(stockMoves)
    .where(and(eq(stockMoves.branchId, branchId), inArray(stockMoves.productId, productIds)))
    .groupBy(stockMoves.productId);

  return new Map(rows.map(({ productId, ...balance }) => [productId, balance]));
};

const lotsOf = async (tx: Tx, branchId: string, productIds: string[]) => {
  const rows = await tx
    .select({
      productId: stockMoves.productId,
      lotNumber: stockMoves.lotNumber,
      expiresAt: stockMoves.expiresAt,
      quantity: quantitySum,
    })
    .from(stockMoves)
    .where(
      and(
        eq(stockMoves.branchId, branchId),
        inArray(stockMoves.productId, productIds),
        sql`${stockMoves.lotNumber} is not null`,
      ),
    )
    .groupBy(stockMoves.productId, stockMoves.lotNumber, stockMoves.expiresAt)
    .having(gt(quantitySum, 0))
    .orderBy(sql`${stockMoves.expiresAt} asc nulls last`, stockMoves.lotNumber);

  const lots = new Map<string, Lot[]>();

  for (const { productId, lotNumber, ...lot } of rows)
    if (lotNumber !== null)
      lots.set(productId, [...(lots.get(productId) ?? []), { lotNumber, ...lot }]);

  return lots;
};

export const stockOf = async (tx: Tx, branchId: string, productIds: string[]) =>
  productIds.length === 0
    ? { balances: new Map<string, Balance>(), lots: new Map<string, Lot[]>() }
    : {
        balances: await balancesOf(tx, branchId, productIds),
        lots: await lotsOf(tx, branchId, productIds),
      };

export const averageCost = (balance: Balance | undefined) =>
  balance && balance.quantity !== 0 ? Math.max(balance.value / balance.quantity, 0) : 0;
