import { ORPCError } from '@orpc/server';
import type { ClientConfig, TillProduct } from '@retail/api/pos-client';
import type { z } from 'zod';
import { productsById } from './catalog.ts';
import type { ItemInput, PricedLine } from './shapes.ts';

/** A line as the hub keeps it, before it has an order. */
export type Line = z.infer<typeof PricedLine>;

const nameOf = (product: { code: string; name: string }) => `${product.code} - ${product.name}`;

/** The amount of a line before its discount, rounded to a whole minor unit. */
const grossOf = (line: { quantity: number; unitPrice: number }) =>
  Math.round(line.quantity * line.unitPrice);

const lineAmount = (line: Line) => grossOf(line) - line.discount;

/**
 * A product's unit price for this many, as retail prices a sale: the lowest of its shelf price and
 * each price list tier the quantity reaches that is open at `at`.
 */
const unitPriceOf = (product: TillProduct, quantity: number, at: Date) =>
  Math.min(
    product.price,
    ...product.tiers
      .filter(
        (tier) =>
          tier.minQuantity <= quantity &&
          (!tier.startsAt || tier.startsAt <= at) &&
          (!tier.endsAt || tier.endsAt > at),
      )
      .map((tier) => tier.price),
  );

/**
 * The order's lines at the store's prices, the cashier's direct discount (a percent of what is
 * left, `directOf`) spread on them. Unknown products and fractions a POS bans are refused.
 */
export const pricedLines = (
  config: ClientConfig,
  items: ItemInput[],
  directOf: (left: number) => number,
  at = new Date(),
) => {
  const products = productsById(config);

  const ordered = new Map<string, number>();

  for (const item of items) {
    ordered.set(item.productId, (ordered.get(item.productId) ?? 0) + item.quantity);
  }

  const lines: Line[] = items.map((item) => {
    const product = products.get(item.productId);

    if (!product) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'Захиалгад байхгүй бараа байна: тохиргоогоо дахин татна уу',
      });
    }

    if (config.pos.banFractions && !Number.isInteger(item.quantity)) {
      throw new ORPCError('BAD_REQUEST', { message: `${product.name}: бутархай тоо оруулахгүй` });
    }

    return {
      id: item.id,
      productId: product.id,
      name: nameOf(product),
      quantity: item.quantity,
      unitPrice: unitPriceOf(product, ordered.get(product.id) ?? item.quantity, at),
      description: item.description ?? null,
      discountPercent: 0,
      discount: 0,
    };
  });

  const direct = directOf(lines.reduce((sum, line) => sum + lineAmount(line), 0));

  for (const line of lines) {
    line.discount = Math.round((lineAmount(line) * direct) / 100);

    const gross = grossOf(line);

    line.discountPercent = gross > 0 ? (line.discount * 100) / gross : 0;
  }

  return { lines, total: lines.reduce((sum, line) => sum + lineAmount(line), 0) };
};
