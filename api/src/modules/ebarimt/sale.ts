import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { companies, products, returnLines, returns } from '#/db/schema.ts';
import { lineRefunds } from '#/modules/returns/returns.ts';
import type { orderWithLines } from '#/modules/selling/orders.ts';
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

  const catalog = await tx
    .select({
      id: products.id,
      name: products.name,
      code: products.code,
      barcode: products.barcode,
      unit: products.unit,
      classificationCode: products.classificationCode,
      cityTax: products.cityTax,
    })
    .from(products)
    .where(
      inArray(
        products.id,
        order.lines.map((line) => line.productId),
      ),
    );

  const byId = new Map(catalog.map((product) => [product.id, product]));

  const refunds = lineRefunds(order);

  return order.lines.flatMap((line) => {
    const product = byId.get(line.productId);

    if (!product) return [];

    return [
      {
        name: product.name,
        code: product.code,
        barcode: product.barcode,
        unit: product.unit,
        classificationCode: product.classificationCode,
        cityTax: product.cityTax,
        unitPrice: line.unitPrice,
        quantity: line.quantity - (back.get(line.id)?.quantity ?? 0),
        amount: (refunds.get(line.id) ?? 0) - (back.get(line.id)?.amount ?? 0),
      },
    ];
  });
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
