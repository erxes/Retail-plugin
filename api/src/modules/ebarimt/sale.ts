import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { companies, returnLines, returns } from '#/db/schema.ts';
import { termsOf } from '#/modules/products/terms.ts';
import { lineRefunds } from '#/modules/returns/returns.ts';
import type { orderWithLines } from '#/modules/selling/rows.ts';
import type { KeptLine } from './build.ts';

export type Order = Awaited<ReturnType<typeof orderWithLines>>;

export const keptLines = async (tx: Tx, order: Order): Promise<KeptLine[]> => {
  const returned = await tx
    .select({
      orderLineId: returnLines.orderLineId,
      quantity: sql`sum(${returnLines.quantity})`.mapWith(Number),
      amount: sql`sum(${returnLines.amount})`.mapWith(Number),
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .where(and(eq(returns.orderId, order.id), eq(returns.status, 'received')))
    .groupBy(returnLines.orderLineId);

  const back = new Map(returned.map((row) => [row.orderLineId, row]));

  const terms = await termsOf(
    tx,
    order.lines.map((line) => line.productId),
  );

  const refunds = lineRefunds(order);

  return order.lines.map((line) => ({
    name: line.name,
    code: line.code ?? '',
    barcode: line.barcode,
    unit: line.unit,
    classificationCode: terms.get(line.productId)?.classificationCode ?? null,
    cityTax: terms.get(line.productId)?.cityTax ?? false,
    unitPrice: line.unitPrice,
    quantity: line.quantity - (back.get(line.id)?.quantity ?? 0),
    amount: (refunds.get(line.id) ?? 0) - (back.get(line.id)?.amount ?? 0),
  }));
};

export const keepsAny = (lines: KeptLine[]) =>
  lines.some((line) => line.quantity > 0 && line.amount > 0);

export const companyNoOf = async (tx: Tx, order: Order) => {
  if (order.billType !== 'company' || !order.companyId) return null;

  const [company] = await tx
    .select({ registerNumber: companies.registerNumber })
    .from(companies)
    .where(eq(companies.id, order.companyId));

  return company?.registerNumber ?? null;
};
