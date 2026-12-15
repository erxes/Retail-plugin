import type { Config, ReportPart } from '@/lib/types';
import { paymentLabel } from '@/modules/payment/labels';

type Product = ReportPart['categories'][number]['products'][number];

const NO_CATEGORY = 'Unknown';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const productLabel = ({ name, code }: Pick<Product, 'name' | 'code'>) => {
  const parts = (code ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);

  const size = parts.length > 1 ? parts.at(-1) : '';

  if (!name.trim()) return code ?? '';

  if (!size || new RegExp(`(^|\\W)${escapeRegExp(size)}($|\\W)`, 'i').test(name)) return name;

  return `${name} / ${size}`;
};

export const categoryName = (name: string) => (name === NO_CATEGORY ? '' : name);

export const cashierName = (config: Config, userId: string) => {
  const user = config.users.find((one) => one.id === userId);

  return user?.fullName || user?.email || (userId ? userId : 'Ажилтангүй захиалга');
};

const paymentTotals = (config: Config, report: ReportPart[]) => {
  const byType = new Map<string, number>([
    ['cash', 0],
    ['mobile', 0],
  ]);

  for (const { amounts } of report) {
    byType.set('cash', (byType.get('cash') ?? 0) + amounts.cashAmount);
    byType.set('mobile', (byType.get('mobile') ?? 0) + amounts.mobileAmount);

    for (const { type, amount } of amounts.byType)
      byType.set(type, (byType.get(type) ?? 0) + amount);
  }

  return [...byType]
    .map(([type, amount]) => ({ type, label: paymentLabel(config, type), amount }))
    .toSorted((a, b) => b.amount - a.amount);
};

const productTotals = (report: ReportPart[]) => {
  const byId = new Map<string, { name: string; category: string; count: number; amount: number }>();

  for (const part of report) {
    for (const category of part.categories) {
      for (const product of category.products) {
        const before = byId.get(product.productId);

        byId.set(product.productId, {
          name: productLabel(product),
          category: categoryName(category.name),
          count: (before?.count ?? 0) + product.count,
          amount: (before?.amount ?? 0) + product.totalAmount,
        });
      }
    }
  }

  return [...byId]
    .map(([id, product]) => ({ id, ...product }))
    .toSorted((a, b) => b.amount - a.amount);
};

export const reportTotals = (config: Config, report: ReportPart[]) => {
  const total = report.reduce((sum, part) => sum + part.amounts.totalAmount, 0);
  const count = report.reduce((sum, part) => sum + part.amounts.count, 0);
  const products = productTotals(report);

  const cashiers = report
    .map((part) => ({
      id: part.userId,
      name: cashierName(config, part.userId),
      amount: part.amounts.totalAmount,
      count: part.amounts.count,
    }))
    .toSorted((a, b) => b.amount - a.amount);

  return {
    total,
    count,
    payments: paymentTotals(config, report),
    cashiers,
    products,
    productCount: products.reduce((sum, product) => sum + product.count, 0),
  };
};

export type ReportProductTotal = ReturnType<typeof productTotals>[number];
