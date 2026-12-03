import { gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { stockLevels, stockMoves } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { createOrder } from '#/modules/purchases/orders.ts';
import { averageCost, quantitySum, valueSum } from '#/modules/stock/ledger.ts';
import { levelColumns } from './levels.ts';

const dueRules = async (tx: Tx, ids: string[] | undefined) => {
  const rows = await tx
    .select(levelColumns)
    .from(stockLevels)
    .where(ids ? inArray(stockLevels.id, ids) : undefined);

  return rows.filter((row) => row.toOrder > 0);
};

const unitCosts = async (tx: Tx, rules: { productId: string; branchId: string }[]) => {
  if (rules.length === 0) return new Map<string, number>();

  const rows = await tx
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      quantity: quantitySum,
      value: valueSum,
    })
    .from(stockMoves)
    .where(
      inArray(
        sql`(${stockMoves.branchId}, ${stockMoves.productId})`,
        rules.map((rule) => sql`(${rule.branchId}, ${rule.productId})`),
      ),
    )
    .groupBy(stockMoves.productId, stockMoves.branchId)
    .having(gt(quantitySum, 0));

  return new Map(rows.map((row) => [`${row.branchId}/${row.productId}`, averageCost(row)]));
};

const Placed = z.object({ id: z.string(), number: z.string() });

type Placed = z.infer<typeof Placed>;

const reorder = writes(PERMISSIONS.purchaseManage)
  .route({ summary: 'Draft purchase orders for the products below their minimum' })
  .input(z.object({ ids: z.array(z.string()).min(1).max(500).optional() }))
  .output(z.object({ orders: z.array(Placed), skipped: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const due = await dueRules(tx, input.ids);
    const costs = await unitCosts(tx, due);
    const skipped = due.filter((rule) => !rule.supplierId).map((rule) => rule.id);

    const groups = Map.groupBy(
      due.filter((rule) => rule.supplierId),
      (rule) => `${rule.supplierId}/${rule.branchId}`,
    );

    const orders = await [...groups.values()].reduce<Promise<Placed[]>>(async (done, rules) => {
      const placed = await done;
      const [first] = rules;

      if (!first?.supplierId) return placed;

      const order = await createOrder(tx, member, {
        supplierId: first.supplierId,
        branchId: first.branchId,
        note: 'Reorder',
        lines: rules.map((rule) => ({
          productId: rule.productId,
          quantity: rule.toOrder,
          unitCost: costs.get(`${rule.branchId}/${rule.productId}`) ?? 0,
        })),
      });

      return [...placed, order];
    }, Promise.resolve([]));

    return { orders, skipped };
  });

export const reorderProcedures = { reorder };
