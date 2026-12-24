import type { ClientConfig } from '@retail/api/pos-client';

/** Whether the till user is one of the POS's admins. */
export const isAdmin = ({ pos }: ClientConfig, userId: string) => pos.adminIds.includes(userId);

/** Admins see the report; cashiers when the POS lets them. */
export const mayReport = (config: ClientConfig, userId: string) =>
  isAdmin(config, userId) ||
  (config.pos.cashierIds.includes(userId) &&
    (config.pos.permissionConfig.cashiers?.seeReport ?? false));
