import type { RouterClient } from '@orpc/server';
import { approvalProcedures } from '#/modules/b2b/approval.ts';
import { portalAccessProcedures } from '#/modules/b2b/portal-access.ts';
import { settingsProcedures } from '#/modules/b2b/settings.ts';
import { storeProcedures } from '#/modules/b2b/stores.ts';
import { zoneProcedures } from '#/modules/b2b/zones.ts';
import { dashboardProcedures } from '#/modules/dashboard/summary.ts';
import { insightProcedures } from '#/modules/insights/insights.ts';
import { categoryProcedures } from '#/modules/products/categories.ts';
import { productWrites } from '#/modules/products/productWrites.ts';
import { productReads } from '#/modules/products/products.ts';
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
import { convertProcedures } from '#/modules/places/convert.ts';
import { gateProcedures } from '#/modules/places/gates.ts';
import { placeWrites } from '#/modules/places/open.ts';
import { placeReads } from '#/modules/places/places.ts';
import { structureProcedures } from '#/modules/places/structure.ts';
import { productPlaceProcedures } from '#/modules/places/productPlaces.ts';
import { noteProcedures } from '#/modules/notes/notes.ts';
import { paymentProcedures } from '#/modules/payments/payments.ts';
import { repDayProcedures } from '#/modules/reps/day.ts';
import { repProcedures } from '#/modules/reps/reps.ts';
import { acceptProcedures } from '#/modules/selling/accept.ts';
import { deliveryProcedures } from '#/modules/selling/deliver.ts';
import { sellingOrderProcedures } from '#/modules/selling/orders.ts';
import { receiveProcedures } from '#/modules/selling/receive.ts';
import { redeliverProcedures } from '#/modules/selling/redeliver.ts';
import { priceListProcedures } from '#/modules/selling/priceLists.ts';
import { quoteProcedures } from '#/modules/selling/prices.ts';
import { stepProcedures } from '#/modules/selling/steps.ts';
import { reportProcedures } from '#/modules/reports/monthly.ts';
import { salesReportProcedures } from '#/modules/reports/sales.ts';
import { receiptProcedures } from '#/modules/ebarimt/receipts.ts';
import { returnProcedures } from '#/modules/returns/returns.ts';
import { returnStepProcedures } from '#/modules/returns/steps.ts';
import { autofillProcedures } from '#/modules/trips/autofill.ts';
import { loadingProcedures } from '#/modules/trips/loading.ts';
import { planProcedures } from '#/modules/trips/plan.ts';
import { runProcedures } from '#/modules/trips/run.ts';
import { settleProcedures } from '#/modules/trips/settle.ts';
import { tripProcedures } from '#/modules/trips/trips.ts';
import { vehicleProcedures } from '#/modules/trips/vehicles.ts';
import { balanceProcedures } from '#/modules/stock/balances.ts';
import { correctionProcedures } from '#/modules/stock/correct.ts';
import { moveListProcedures } from '#/modules/stock/moveList.ts';
import { documentProcedures } from '#/modules/stock/documents.ts';
import { postProcedures } from '#/modules/stock/post.ts';
import { reservationProcedures } from '#/modules/stock/reservations.ts';
import { posCoverProcedures } from '#/modules/pos/covers.ts';
import { posDeviceProcedures } from '#/modules/pos/devices.ts';
import { posProcedures } from '#/modules/pos/pos.ts';
import { posStaffProcedures, tillCredentialProcedures } from '#/modules/pos/staff.ts';
import { visitProcedures } from '#/modules/visits/visits.ts';
import { workProcedures } from '#/modules/visits/work.ts';

export const router = {
  me: meProcedures,
  places: {
    ...placeReads,
    ...placeWrites,
    ...gateProcedures,
    ...convertProcedures,
    ...structureProcedures,
  },
  productPlaces: productPlaceProcedures,
  catalog: catalogProcedures,
  reps: { ...repProcedures, ...repDayProcedures },
  fulfilment: boardProcedures,
  pickLists: { ...pickListProcedures, ...pickingProcedures },
  vehicles: vehicleProcedures,
  trips: {
    ...tripProcedures,
    ...planProcedures,
    ...autofillProcedures,
    ...runProcedures,
    ...settleProcedures,
    ...loadingProcedures,
  },
  products: { ...productReads, ...productWrites },
  productCategories: categoryProcedures,
  customers: customerProcedures,
  companies: companyProcedures,
  orders: {
    ...sellingOrderProcedures,
    ...acceptProcedures,
    ...deliveryProcedures,
    ...receiveProcedures,
    ...redeliverProcedures,
    ...stepProcedures,
  },
  payments: paymentProcedures,
  notes: noteProcedures,
  returns: { ...returnProcedures, ...returnStepProcedures },
  receipts: receiptProcedures,
  prices: quoteProcedures,
  priceLists: priceListProcedures,
  coupons: couponProcedures,
  vouchers: voucherProcedures,
  points: pointProcedures,
  credit: { ...accountProcedures, ...moveProcedures },
  stockDocuments: { ...documentProcedures, ...postProcedures, ...correctionProcedures },
  stock: { ...balanceProcedures, ...moveListProcedures, ...reservationProcedures },
  visits: { ...visitProcedures, ...workProcedures },
  zones: zoneProcedures,
  b2bStores: { ...storeProcedures, ...approvalProcedures },
  b2bPortal: portalAccessProcedures,
  settings: settingsProcedures,
  dashboard: dashboardProcedures,
  insights: insightProcedures,
  reports: { ...reportProcedures, ...salesReportProcedures },
  pos: { ...posProcedures, ...posStaffProcedures },
  posDevices: posDeviceProcedures,
  posCovers: posCoverProcedures,
};

/**
 * What the web calls: the documented routes, and the ones that hand over a credential (a till
 * password, a new till's code), which scripts and the assistant are never offered.
 */
export const webRouter = { ...router, tillCredentials: tillCredentialProcedures };

export type Client = RouterClient<typeof webRouter>;
