import type { InferClientInputs } from '@orpc/client';
import type { Client } from '@retail/api';
import type { TFunction } from 'i18next';

/** A unit retail's form offers; core may keep another a member typed there. */
export type ProductUnit = NonNullable<InferClientInputs<Client>['products']['create']['unit']>;

export const PRODUCT_UNITS: ProductUnit[] = ['pcs', 'box', 'pack', 'bottle', 'kg', 'g', 'l', 'ml'];

export const UNIT_LABELS: Record<ProductUnit, [key: string, label: string]> = {
  pcs: ['unit-pcs', 'Piece'],
  box: ['unit-box', 'Box'],
  pack: ['unit-pack', 'Pack'],
  bottle: ['unit-bottle', 'Bottle'],
  kg: ['unit-kg', 'Kilogram'],
  g: ['unit-g', 'Gram'],
  l: ['unit-l', 'Litre'],
  ml: ['unit-ml', 'Millilitre'],
};

/** Retail's unit of a product, or the unit as core keeps it. */
export const unitOf = (unit: string) => PRODUCT_UNITS.find((one) => one === unit);

/** A unit's name: retail's own, or the unit as core keeps it. */
export const unitLabel = (t: TFunction<'retail'>, unit: string) => {
  const known = unitOf(unit);

  return known ? t(...UNIT_LABELS[known]) : unit;
};
