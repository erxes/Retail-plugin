import type { RouterClient } from '@orpc/server';
import { approvalProcedures } from '#/modules/b2b/approval.ts';
import { portalAccessProcedures } from '#/modules/b2b/portal-access.ts';
import { settingsProcedures } from '#/modules/b2b/settings.ts';
import { storeProcedures } from '#/modules/b2b/stores.ts';
import { zoneProcedures } from '#/modules/b2b/zones.ts';
import { dashboardProcedures } from '#/modules/dashboard/summary.ts';
import { insightProcedures } from '#/modules/insights/insights.ts';
import { categoryProcedures } from '#/modules/products/categories.ts';
import { productProcedures } from '#/modules/products/products.ts';
import { companyProcedures } from '#/modules/contacts/companies.ts';
import { customerProcedures } from '#/modules/contacts/customers.ts';
import { accountProcedures } from '#/modules/credit/accounts.ts';
import { moveProcedures } from '#/modules/credit/moves.ts';
import { couponProcedures } from '#/modules/loyalty/coupons.ts';
import { pointProcedures } from '#/modules/loyalty/points.ts';
import { voucherProcedures } from '#/modules/loyalty/vouchers.ts';
import { catalogProcedures } from '#/modules/catalog/catalog.ts';
import { boardProcedures } from '#/modules/fulfilment/board.ts';
import { pickListProcedures } from '#/modules/fulfilment/lists.ts';
import { pickingProcedures } from '#/modules/fulfilment/picking.ts';
import { meProcedures } from '#/modules/me/me.ts';
import { placeProcedures } from '#/modules/places/places.ts';
import { productPlaceProcedures } from '#/modules/places/productPlaces.ts';
import { repDayProcedures } from '#/modules/reps/day.ts';
import { repProcedures } from '#/modules/reps/reps.ts';
import { acceptProcedures } from '#/modules/selling/accept.ts';
import { deliveryProcedures } from '#/modules/selling/deliver.ts';
import { sellingOrderProcedures } from '#/modules/selling/orders.ts';
import { priceListProcedures } from '#/modules/selling/priceLists.ts';
import { quoteProcedures } from '#/modules/selling/prices.ts';
import { stepProcedures } from '#/modules/selling/steps.ts';
import { orderProcedures } from '#/modules/purchases/orders.ts';
import { receiveProcedures } from '#/modules/purchases/receive.ts';
import { levelProcedures } from '#/modules/replenishment/levels.ts';
import { reportProcedures } from '#/modules/reports/monthly.ts';
import { salesReportProcedures } from '#/modules/reports/sales.ts';
import { regionProcedures } from '#/modules/regions/regions.ts';
import { receiptProcedures } from '#/modules/ebarimt/receipts.ts';
import { returnProcedures } from '#/modules/returns/returns.ts';
import { returnStepProcedures } from '#/modules/returns/steps.ts';
import { reorderProcedures } from '#/modules/replenishment/reorder.ts';
import { autofillProcedures } from '#/modules/trips/autofill.ts';
import { planProcedures } from '#/modules/trips/plan.ts';
import { runProcedures } from '#/modules/trips/run.ts';
import { tripProcedures } from '#/modules/trips/trips.ts';
import { vehicleProcedures } from '#/modules/trips/vehicles.ts';
import { balanceProcedures } from '#/modules/stock/balances.ts';
import { documentProcedures } from '#/modules/stock/documents.ts';
import { postProcedures } from '#/modules/stock/post.ts';
import { reservationProcedures } from '#/modules/stock/reservations.ts';
import { visitProcedures } from '#/modules/visits/visits.ts';
import { workProcedures } from '#/modules/visits/work.ts';

export const router = {
  me: meProcedures,
  places: placeProcedures,
  productPlaces: productPlaceProcedures,
  catalog: catalogProcedures,
  reps: { ...repProcedures, ...repDayProcedures },
  fulfilment: boardProcedures,
  pickLists: { ...pickListProcedures, ...pickingProcedures },
  vehicles: vehicleProcedures,
  trips: { ...tripProcedures, ...planProcedures, ...autofillProcedures, ...runProcedures },
  products: productProcedures,
  productCategories: categoryProcedures,
  customers: customerProcedures,
  companies: companyProcedures,
  orders: {
    ...sellingOrderProcedures,
    ...acceptProcedures,
    ...deliveryProcedures,
    ...stepProcedures,
  },
  returns: { ...returnProcedures, ...returnStepProcedures },
  receipts: receiptProcedures,
  prices: quoteProcedures,
  priceLists: priceListProcedures,
  coupons: couponProcedures,
  vouchers: voucherProcedures,
  points: pointProcedures,
  credit: { ...accountProcedures, ...moveProcedures },
  regions: regionProcedures,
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
  insights: insightProcedures,
  reports: { ...reportProcedures, ...salesReportProcedures },
};

export type Client = RouterClient<typeof router>;
