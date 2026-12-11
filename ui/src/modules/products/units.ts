import type { Product } from './useProducts.ts';

export type ProductUnit = Product['unit'];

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
