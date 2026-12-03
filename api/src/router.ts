import type { RouterClient } from '@orpc/server';
import { approvalProcedures } from '#/modules/b2b/approval.ts';
import { portalAccessProcedures } from '#/modules/b2b/portal-access.ts';
import { settingsProcedures } from '#/modules/b2b/settings.ts';
import { storeProcedures } from '#/modules/b2b/stores.ts';
import { zoneProcedures } from '#/modules/b2b/zones.ts';
import { dashboardProcedures } from '#/modules/dashboard/summary.ts';
import { orderProcedures } from '#/modules/purchases/orders.ts';
import { receiveProcedures } from '#/modules/purchases/receive.ts';
import { levelProcedures } from '#/modules/replenishment/levels.ts';
import { reportProcedures } from '#/modules/reports/monthly.ts';
import { reorderProcedures } from '#/modules/replenishment/reorder.ts';
import { balanceProcedures } from '#/modules/stock/balances.ts';
import { documentProcedures } from '#/modules/stock/documents.ts';
import { postProcedures } from '#/modules/stock/post.ts';
import { reservationProcedures } from '#/modules/stock/reservations.ts';
import { visitProcedures } from '#/modules/visits/visits.ts';
import { workProcedures } from '#/modules/visits/work.ts';

export const router = {
  stockDocuments: { ...documentProcedures, ...postProcedures },
  stock: { ...balanceProcedures, ...reservationProcedures },
  stockLevels: { ...levelProcedures, ...reorderProcedures },
  purchaseOrders: { ...orderProcedures, ...receiveProcedures },
  visits: { ...visitProcedures, ...workProcedures },
  zones: zoneProcedures,
  b2bStores: { ...storeProcedures, ...approvalProcedures },
  b2bPortal: portalAccessProcedures,
  settings: settingsProcedures,
  dashboard: dashboardProcedures,
  reports: reportProcedures,
};

export type Client = RouterClient<typeof router>;
