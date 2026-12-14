import type { PluginMember } from '@erxes/plugin-sdk';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { companies, products, stockLevels, stockMoves } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { createOrder } from '#/modules/purchases/orders.ts';
import { createDraft } from '#/modules/selling/orders.ts';
import { averageCost, quantitySum, valueSum } from '#/modules/stock/ledger.ts';
import { levelColumns } from './levels.ts';

const dueRules = async (tx: Tx, ids: string[] | undefined) => {
  const rows = await tx
    .select(levelColumns)
    .from(stockLevels)
    .where(ids ? inArray(stockLevels.id, ids) : undefined);

  return rows.filter((row) => row.toOrder > 0);
};

type Rule = { productId: string; branchId: string };

const orderable = async <T extends Rule & { supplierId: string | null }>(tx: Tx, rules: T[]) => {
  const productIds = rules.map((rule) => rule.productId);
  const supplierIds = rules.flatMap((rule) => (rule.supplierId ? [rule.supplierId] : []));

  const live = new Set([
    ...(productIds.length
      ? await tx
          .select({ id: products.id })
          .from(products)
          .where(and(inArray(products.id, productIds), eq(products.status, 'active')))
      : []
    ).map((row) => `product/${row.id}`),
    ...(supplierIds.length
      ? await tx
          .select({ id: companies.id })
          .from(companies)
          .where(and(inArray(companies.id, supplierIds), eq(companies.status, 'active')))
      : []
    ).map((row) => `company/${row.id}`),
  ]);

  return rules.filter(
    (rule) =>
      rule.supplierId &&
      live.has(`product/${rule.productId}`) &&
      live.has(`company/${rule.supplierId}`),
  );
};

const pairsOf = (rules: Rule[]) =>
  inArray(
    sql`(${stockMoves.branchId}, ${stockMoves.productId})`,
    rules.map((rule) => sql`(${rule.branchId}, ${rule.productId})`),
  );

const lastCosts = (tx: Tx, rules: Rule[]) =>
  tx
    .selectDistinctOn([stockMoves.branchId, stockMoves.productId], {
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      unitCost: stockMoves.unitCost,
    })
    .from(stockMoves)
    .where(and(pairsOf(rules), gt(stockMoves.quantity, 0), gt(stockMoves.unitCost, 0)))
    .orderBy(stockMoves.branchId, stockMoves.productId, desc(stockMoves.movedAt));

const unitCosts = async (tx: Tx, rules: Rule[]) => {
  if (rules.length === 0) return new Map<string, number>();

  const rows = await tx
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      quantity: quantitySum,
      value: valueSum,
    })
    .from(stockMoves)
    .where(pairsOf(rules))
    .groupBy(stockMoves.productId, stockMoves.branchId)
    .having(gt(quantitySum, 0));

  return new Map([
    ...(await lastCosts(tx, rules)).map(
      (row) => [`${row.branchId}/${row.productId}`, row.unitCost] as const,
    ),
    ...rows.map((row) => [`${row.branchId}/${row.productId}`, averageCost(row)] as const),
  ]);
};

const Placed = z.object({ id: z.string(), number: z.string() });

type Placed = z.infer<typeof Placed>;

type DueRule = Awaited<ReturnType<typeof dueRules>>[number];

/** One draft transfer per source and place, of what each rule lacks. */
const askTransfers = async (tx: Tx, member: PluginMember, rules: DueRule[]) => {
  const live = new Set(
    rules.length
      ? (
          await tx
            .select({ id: products.id })
            .from(products)
            .where(
              and(
                inArray(
                  products.id,
                  rules.map((rule) => rule.productId),
                ),
                eq(products.status, 'active'),
              ),
            )
        ).map((row) => row.id)
      : [],
  );

  const groups = Map.groupBy(
    rules.filter((rule) => live.has(rule.productId)),
    (rule) => `${rule.sourceBranchId}/${rule.branchId}`,
  );

  const skipped = rules.filter((rule) => !live.has(rule.productId)).map((rule) => rule.id);

  const placed = await [...groups.values()].reduce<Promise<Placed[]>>(async (done, same) => {
    const asked = await done;
    const [first] = same;

    if (!first?.sourceBranchId) return asked;

    const order = await createDraft(tx, member, {
      kind: 'transfer',
      branchId: first.sourceBranchId,
      toBranchId: first.branchId,
      customerId: null,
      companyId: null,
      billType: 'person',
      deliveryDate: null,
      payment: null,
      couponCode: null,
      pointsSpent: 0,
      note: 'Reorder',
      lines: same.map((rule) => ({
        productId: rule.productId,
        quantity: rule.toOrder,
        discount: 0,
      })),
    });

    return [...asked, { id: order.id, number: order.number }];
  }, Promise.resolve([]));

  return { placed, skipped };
};

const reorder = writes(PERMISSIONS.purchaseManage)
  .route({
    summary:
      'Draft purchase orders, or transfers from the place a rule names, for the products below their minimum',
  })
  .input(z.object({ ids: z.array(z.string()).min(1).max(500).optional() }))
  .output(
    z.object({
      orders: z.array(Placed),
      transfers: z.array(Placed),
      skipped: z.array(z.string()),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const due = await dueRules(tx, input.ids);
    const fromPlaces = due.filter((rule) => rule.sourceBranchId);
    const transfers = await askTransfers(tx, member, fromPlaces);

    const ready = await orderable(
      tx,
      due.filter((rule) => !rule.sourceBranchId),
    );

    const costs = await unitCosts(tx, ready);

    const skipped = [
      ...transfers.skipped,
      ...due.filter((rule) => !rule.sourceBranchId && !ready.includes(rule)).map((rule) => rule.id),
    ];

    const groups = Map.groupBy(ready, (rule) => `${rule.supplierId}/${rule.branchId}`);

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

    return { orders, transfers: transfers.placed, skipped };
  });

export const reorderProcedures = { reorder };
