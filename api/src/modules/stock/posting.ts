import type { stockLines, stockMoves } from '#/db/schema.ts';
import { averageCost, type Balance, type Lot } from './ledger.ts';
import type { Shortage, StockKind } from './schemas.ts';

interface PostedDocument {
  kind: StockKind;
  branchId: string;
  toBranchId: string | null;
}

type PostedLine = Pick<
  typeof stockLines.$inferSelect,
  'id' | 'productId' | 'quantity' | 'unitCost' | 'lotNumber' | 'expiresAt'
>;

type Move = Pick<
  typeof stockMoves.$inferSelect,
  'productId' | 'branchId' | 'quantity' | 'unitCost' | 'lotNumber' | 'expiresAt'
>;

export interface Plan {
  moves: Move[];
  counted: { lineId: string; systemQuantity: number }[];
  shortages: Shortage[];
}

export interface Stock {
  balances: Map<string, Balance>;
  lots: Map<string, Lot[]>;
}

const availableOf = (line: PostedLine, stock: Stock) =>
  line.lotNumber === null
    ? (stock.balances.get(line.productId)?.quantity ?? 0)
    : (stock.lots.get(line.productId)?.find((lot) => lot.lotNumber === line.lotNumber)?.quantity ??
      0);

const changeOf = (kind: StockKind, line: PostedLine, available: number) => {
  if (kind === 'receipt' || kind === 'adjustment') return line.quantity;

  if (kind === 'count') return line.quantity - available;

  return -line.quantity;
};

const unitCostOf = (kind: StockKind, line: PostedLine, change: number, average: number) => {
  if (kind === 'receipt') return line.unitCost;

  if (change > 0 && line.unitCost > 0) return line.unitCost;

  return average;
};

const takeLots = (line: PostedLine, quantity: number, lots: Lot[]) => {
  if (line.lotNumber !== null)
    return [{ lotNumber: line.lotNumber, expiresAt: line.expiresAt, quantity }];

  const taken: { lotNumber: string | null; expiresAt: Date | null; quantity: number }[] = [];
  let left = quantity;

  for (const lot of lots) {
    const take = Math.min(lot.quantity, left);

    if (take <= 0) continue;

    lot.quantity -= take;
    left -= take;
    taken.push({ lotNumber: lot.lotNumber, expiresAt: lot.expiresAt, quantity: take });
  }

  if (left > 0) taken.push({ lotNumber: null, expiresAt: null, quantity: left });

  return taken;
};

const movesOf = (line: PostedLine, change: number, unitCost: number, stock: Stock) => {
  const base = { productId: line.productId, unitCost };

  if (change > 0)
    return [{ ...base, quantity: change, lotNumber: line.lotNumber, expiresAt: line.expiresAt }];

  return takeLots(line, -change, stock.lots.get(line.productId) ?? []).map((lot) => ({
    ...base,
    ...lot,
    quantity: -lot.quantity,
  }));
};

export const planPosting = (document: PostedDocument, lines: PostedLine[], stock: Stock): Plan => {
  const plan: Plan = { moves: [], counted: [], shortages: [] };

  for (const line of lines) {
    const available = availableOf(line, stock);
    const change = changeOf(document.kind, line, available);
    const average = averageCost(stock.balances.get(line.productId));
    const unitCost = unitCostOf(document.kind, line, change, average);

    if (document.kind === 'count')
      plan.counted.push({ lineId: line.id, systemQuantity: available });

    if (change < 0 && available + change < 0)
      plan.shortages.push({ productId: line.productId, available, requested: -change });

    if (change === 0) continue;

    const moves = movesOf(line, change, unitCost, stock);

    plan.moves.push(...moves.map((move) => ({ ...move, branchId: document.branchId })));

    const { toBranchId } = document;

    if (toBranchId)
      plan.moves.push(
        ...moves.map((move) => ({ ...move, branchId: toBranchId, quantity: -move.quantity })),
      );
  }

  return plan;
};
