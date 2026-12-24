import { ORPCError } from '@orpc/server';
import type { ClientConfig } from '@retail/api/pos-client';
import { isAdmin } from '#/auth/roles.ts';

/**
 * The percent the cashier's direct discount takes off each sold line, checked against what the
 * POS lets their role give: an amount turns into its percent of `base`, what pricing plans and a
 * coupon left of the sold lines.
 */
export const directDiscountPercent = (
  config: ClientConfig,
  userId: string,
  { directDiscount, directIsAmount }: { directDiscount: number; directIsAmount: boolean },
  base: number,
) => {
  if (!directDiscount || base <= 0) return 0;

  const staff = config.pos.permissionConfig[isAdmin(config, userId) ? 'admins' : 'cashiers'];
  const limit = staff?.directDiscount ? (staff.directDiscountLimit ?? 0) : 0;

  if (!limit) {
    throw new ORPCError('FORBIDDEN', { message: 'Танд хөнгөлөлт өгөх эрх алга' });
  }

  const percent = directIsAmount ? (directDiscount * 100) / base : directDiscount;

  if (percent > limit + 1e-9) {
    throw new ORPCError('BAD_REQUEST', {
      message: `Хөнгөлөлт ${limit}%-иас хэтэрч болохгүй`,
    });
  }

  return percent;
};
