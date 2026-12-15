import { ORPCError } from '@orpc/server';
import type { ClientConfig } from '@retail/api/pos-client';
import { z } from 'zod';
import { productsById } from '#/orders/catalog.ts';
import { tillProcedure } from '#/orders/orders.ts';
import { mayReport } from '#/orders/screens.ts';
import { reportOrders, ReportRange } from './orders.ts';

type Found = Awaited<ReturnType<typeof reportOrders>>;

const Sold = z.object({
  name: z.string(),
  code: z.string().nullable(),
  unitPrice: z.number(),
  count: z.number(),
  totalAmount: z.number(),
});

type Sold = z.infer<typeof Sold>;

/** One cashier's part of the report. */
const CashierPart = z.object({
  userId: z.string(),
  amounts: z.object({
    cashAmount: z.number(),
    mobileAmount: z.number(),
    totalAmount: z.number(),
    count: z.int().min(0),
    byType: z.array(z.object({ type: z.string(), amount: z.number() })),
  }),
  categories: z.array(
    z.object({
      categoryId: z.string(),
      name: z.string(),
      products: z.array(Sold.extend({ productId: z.string() })),
    }),
  ),
});

const add = (totals: Map<string, number>, key: string, amount: number) => {
  if (amount) totals.set(key, (totals.get(key) ?? 0) + amount);
};

/** One cashier's part: their orders' payments, and the products sold by category. */
const cashierPart = (config: ClientConfig, { orders, items }: Found, userId: string) => {
  const own = orders.filter((order) => (order.userId ?? '') === userId);
  const ids = new Set(own.map((order) => order.id));
  const byType = new Map<string, number>();
  const products = productsById(config);
  const names = new Map(config.categories.map((category) => [category.id, category.name]));

  const categories = new Map<string, Map<string, Sold>>();

  for (const order of own) {
    for (const one of order.paidAmounts) add(byType, one.type, one.amount);
  }

  for (const item of items.filter((line) => ids.has(line.orderId))) {
    const product = products.get(item.productId);
    const categoryId = product?.categoryId ?? '';
    const sold = categories.get(categoryId) ?? new Map<string, Sold>();
    const before = sold.get(item.productId);

    sold.set(item.productId, {
      name: product?.name ?? item.name,
      code: product?.code ?? null,
      unitPrice: item.unitPrice,
      count: (before?.count ?? 0) + item.quantity,
      totalAmount:
        (before?.totalAmount ?? 0) + Math.round(item.quantity * item.unitPrice) - item.discount,
    });
    categories.set(categoryId, sold);
  }

  return {
    userId,
    amounts: {
      cashAmount: own.reduce((sum, order) => sum + order.cashAmount, 0),
      mobileAmount: own.reduce((sum, order) => sum + order.mobileAmount, 0),
      totalAmount: own.reduce((sum, order) => sum + order.totalAmount, 0),
      count: own.length,
      byType: [...byType].map(([type, amount]) => ({ type, amount })),
    },
    categories: [...categories].map(([categoryId, sold]) => ({
      categoryId,
      name: names.get(categoryId) ?? 'Unknown',
      products: [...sold].map(([productId, product]) => ({ productId, ...product })),
    })),
  };
};

/**
 * The report per cashier, as the old daily report: the orders whose chosen date is in the range,
 * their payments by type and the products sold, by category. Orders no cashier took come last.
 */
const daily = tillProcedure
  .input(ReportRange)
  .output(z.array(CashierPart))
  .handler(async ({ context: { till }, input }) => {
    if (!mayReport(till.config, till.userId))
      throw new ORPCError('FORBIDDEN', { message: 'Тайлан харах эрхгүй байна' });

    const found = await reportOrders(till.posId, input);

    const users = [...new Set(found.orders.map((order) => order.userId ?? ''))].toSorted((a, b) =>
      a === '' ? 1 : b === '' ? -1 : a.localeCompare(b),
    );

    return users.map((userId) => cashierPart(till.config, found, userId));
  });

export const reportProcedures = { daily };
