import { ORPCError } from '@orpc/server';
import {
  type ClientConfig,
  couponOff,
  shareOut,
  type TillCoupon,
  type TillProduct,
} from '@retail/api/pos-client';
import type { z } from 'zod';
import { productsById } from './catalog.ts';
import type { ItemInput, PricedLine } from './shapes.ts';

/** A line as the hub keeps it, before it has an order. */
export type Line = z.infer<typeof PricedLine>;

const nameOf = (product: { code: string; name: string }) => `${product.code} - ${product.name}`;

/** What a line comes to, before its discount and after, in whole minor units. */
const grossOf = (line: { quantity: number; unitPrice: number }) =>
  Math.round(line.quantity * line.unitPrice);

const lineAmount = (line: Line) => grossOf(line) - line.discount;

/** What the lines come to, less every discount on them. */
export const totalOf = (lines: Line[]) => lines.reduce((sum, line) => sum + lineAmount(line), 0);

/** What they come to without the coupon: what its least is of. */
export const subtotalOf = (lines: Line[]) =>
  lines.reduce((sum, line) => sum + lineAmount(line) + line.couponDiscount, 0);

/**
 * The lines with this coupon, or none, beside the cashier's own discount: each has its share of what
 * the coupon takes off the order, as retail shares it. Below the coupon's least that is nothing.
 */
export const withCoupon = <T extends Line>(lines: T[], coupon: TillCoupon | null): T[] => {
  const subtotal = subtotalOf(lines);
  const off = coupon && subtotal >= coupon.minTotal ? couponOff(coupon, subtotal) : 0;

  const shares = shareOut(
    off,
    lines.map((line) => lineAmount(line) + line.couponDiscount),
  );

  return lines.map((line, index) => {
    const couponDiscount = shares[index] ?? 0;
    const discount = line.discount - line.couponDiscount + couponDiscount;
    const gross = grossOf(line);

    return {
      ...line,
      couponDiscount,
      discount,
      discountPercent: gross > 0 ? (discount * 100) / gross : 0,
    };
  });
};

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
 * The order's lines at the store's prices, less the cashier's direct discount, a percent of what they
 * come to (`directOf`), and then the coupon. Unknown products and fractions a POS bans are refused.
 */
export const pricedLines = (
  config: ClientConfig,
  items: ItemInput[],
  { directOf, coupon }: { directOf: (whole: number) => number; coupon: TillCoupon | null },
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
      couponDiscount: 0,
    };
  });

  const direct = directOf(totalOf(lines));

  return withCoupon(
    lines.map((line) => ({ ...line, discount: Math.round((grossOf(line) * direct) / 100) })),
    coupon,
  );
};
