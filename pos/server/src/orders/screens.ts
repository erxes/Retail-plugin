import type { ClientConfig } from '@retail/api/pos-client';

/** Admins see the report; cashiers when the POS lets them. */
export const mayReport = ({ pos }: ClientConfig, userId: string) =>
  pos.adminIds.includes(userId) ||
  (pos.cashierIds.includes(userId) && (pos.permissionConfig.cashiers?.seeReport ?? false));
