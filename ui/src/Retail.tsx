import { IconSettings } from '@tabler/icons-react';
import { lazy, Suspense } from 'react';
import { addPluginStyles, AppLayout, AppLayoutFooterLink, RecordPage } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { SettingsPage } from '@/b2b/SettingsPage.tsx';
import { StoresPage } from '@/b2b/StoresPage.tsx';
import { B2B_STORE_TYPE, ZONE_TYPE } from '@/b2b/useB2b.tsx';
import { ZonesPage } from '@/b2b/ZonesPage.tsx';
import { CompaniesPage } from '@/contacts/CompaniesPage.tsx';
import { AccountsPage } from '@/credit/AccountsPage.tsx';
import { MovesPage } from '@/credit/MovesPage.tsx';
import { CREDIT_ACCOUNT_TYPE } from '@/credit/useCredit.ts';
import { CustomersPage } from '@/contacts/CustomersPage.tsx';
import { DashboardPage } from '@/dashboard/DashboardPage.tsx';
import { InsightsPage } from '@/insights/InsightsPage.tsx';
import { HomePage } from '@/home/HomePage.tsx';
import { CategoriesPage } from '@/products/CategoriesPage.tsx';
import { ProductsPage } from '@/products/ProductsPage.tsx';
import { PRODUCT_CATEGORY_TYPE, PRODUCT_TYPE } from '@/products/useProducts.ts';
import { COMPANY_TYPE, CUSTOMER_TYPE } from '@/contacts/useContacts.ts';
import { CouponsPage } from '@/loyalty/CouponsPage.tsx';
import { LoyaltySettingsPage } from '@/loyalty/LoyaltySettingsPage.tsx';
import { MembersPage } from '@/loyalty/MembersPage.tsx';
import { COUPON_TYPE, MEMBER_TYPE, VOUCHER_TYPE } from '@/loyalty/useLoyalty.ts';
import { VouchersPage } from '@/loyalty/VouchersPage.tsx';
import { PlacementPage } from '@/places/PlacementPage.tsx';
import { PlacesPage } from '@/places/PlacesPage.tsx';
import { PLACE_TYPE } from '@/places/usePlaces.ts';
import { RepsPage } from '@/reps/RepsPage.tsx';
import { REP_TYPE } from '@/reps/useReps.ts';
import { PosOrdersPage } from '@/selling/PosOrdersPage.tsx';
import { TransfersPage } from '@/selling/TransfersPage.tsx';
import { ReturnsPage } from '@/returns/ReturnsPage.tsx';
import { RETURN_TYPE } from '@/returns/useReturns.ts';
import { PosPage } from '@/selling/PosPage.tsx';
import { PriceListsPage } from '@/selling/PriceListsPage.tsx';
import { EbarimtSettingsPage } from '@/selling/EbarimtSettingsPage.tsx';
import { ReceiptsPage } from '@/selling/ReceiptsPage.tsx';
import { RepOrdersPage } from '@/selling/RepOrdersPage.tsx';
import { ShopOrdersPage } from '@/selling/ShopOrdersPage.tsx';
import { ORDER_TYPE, PRICE_LIST_TYPE } from '@/selling/useOrders.ts';
import { MonthlyReportPage } from '@/reports/MonthlyReportPage.tsx';
import { MovementReportPage } from '@/reports/MovementReportPage.tsx';
import { SalesReportPage } from '@/reports/SalesReportPage.tsx';
import { PurchaseOrdersPage } from '@/purchases/PurchaseOrdersPage.tsx';
import { PURCHASE_ORDER_TYPE } from '@/purchases/usePurchaseOrders.ts';
import { StockLevelsPage } from '@/replenishment/StockLevelsPage.tsx';
import { STOCK_LEVEL_TYPE } from '@/replenishment/useStockLevels.ts';
import { BalancesPage } from '@/stock/BalancesPage.tsx';
import { LotsPage } from '@/stock/LotsPage.tsx';
import { ReservationsPage } from '@/stock/ReservationsPage.tsx';
import { StockDocumentsPage } from '@/stock/StockDocumentsPage.tsx';
import { STOCK_DOCUMENT_TYPE } from '@/stock/useStockDocuments.ts';
import { TripsPage } from '@/trips/TripsPage.tsx';
import { VehiclesPage } from '@/trips/VehiclesPage.tsx';
import { TRIP_TYPE } from '@/trips/useTrips.ts';
import { VEHICLE_TYPE } from '@/trips/useVehicles.ts';
import { STORE_VISIT_TYPE } from '@/visits/useVisits.tsx';
import { VisitsPage } from '@/visits/VisitsPage.tsx';
import { paths } from '~/layout/paths.ts';
import { RetailSidebar } from '~/layout/RetailSidebar.tsx';
import { PLUGIN } from '~/orpc.ts';

const RegionsPage = lazy(async () => ({
  default: (await import('@/regions/RegionsPage.tsx')).RegionsPage,
}));

import css from './styles.css?inline';

addPluginStyles(PLUGIN, css);

const RecordRoute = ({ contentType, listPath }: { contentType: string; listPath: string }) => (
  <RecordPage contentType={contentType} contentId={useParams().id ?? ''} listPath={listPath} />
);

const RECORD_ROUTES = [
  { path: 'catalog/product/:id', contentType: PRODUCT_TYPE, listPath: paths.products },
  { path: 'catalog/category/:id', contentType: PRODUCT_CATEGORY_TYPE, listPath: paths.categories },
  { path: 'contacts/customer/:id', contentType: CUSTOMER_TYPE, listPath: paths.customers },
  { path: 'contacts/company/:id', contentType: COMPANY_TYPE, listPath: paths.companies },
  { path: 'selling/order/:id', contentType: ORDER_TYPE, listPath: paths.posOrders },
  { path: 'selling/return/:id', contentType: RETURN_TYPE, listPath: paths.returns },
  { path: 'selling/price-list/:id', contentType: PRICE_LIST_TYPE, listPath: paths.priceLists },
  { path: 'loyalty/member/:id', contentType: MEMBER_TYPE, listPath: paths.loyaltyMembers },
  { path: 'credit/account/:id', contentType: CREDIT_ACCOUNT_TYPE, listPath: paths.creditAccounts },
  { path: 'loyalty/coupon/:id', contentType: COUPON_TYPE, listPath: paths.coupons },
  { path: 'loyalty/voucher/:id', contentType: VOUCHER_TYPE, listPath: paths.vouchers },
  { path: 'stock/document/:id', contentType: STOCK_DOCUMENT_TYPE, listPath: paths.documents },
  { path: 'stock/place/:id', contentType: PLACE_TYPE, listPath: paths.places },
  { path: 'stock/trip/:id', contentType: TRIP_TYPE, listPath: paths.trips },
  { path: 'settings/vehicle/:id', contentType: VEHICLE_TYPE, listPath: paths.vehicles },
  { path: 'field/rep/:id', contentType: REP_TYPE, listPath: paths.reps },
  {
    path: 'procurement/order/:id',
    contentType: PURCHASE_ORDER_TYPE,
    listPath: paths.purchaseOrders,
  },
  { path: 'procurement/reorder/:id', contentType: STOCK_LEVEL_TYPE, listPath: paths.stockLevels },
  { path: 'field/visit/:id', contentType: STORE_VISIT_TYPE, listPath: paths.visits },
  { path: 'b2b/store/:id', contentType: B2B_STORE_TYPE, listPath: paths.b2bStores },
  { path: 'b2b/zone/:id', contentType: ZONE_TYPE, listPath: paths.zones },
];

export const Retail = () => {
  const { t } = useTranslation('retail');

  return (
    <AppLayout
      id={PLUGIN}
      title={t('retail', 'Retail')}
      sidebar={<RetailSidebar />}
      footer={
        <AppLayoutFooterLink
          to={paths.settings}
          name={t('settings', 'Settings')}
          icon={IconSettings}
        />
      }
    >
      <Routes>
        <Route path="home" element={<HomePage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="reports/monthly" element={<MonthlyReportPage />} />
        <Route path="reports/movement" element={<MovementReportPage />} />
        <Route path="reports/sales" element={<SalesReportPage />} />
        <Route path="catalog/products" element={<ProductsPage />} />
        <Route path="catalog/categories" element={<CategoriesPage />} />
        <Route path="contacts/customers" element={<CustomersPage />} />
        <Route path="contacts/companies" element={<CompaniesPage />} />
        <Route path="selling/pos" element={<PosPage />} />
        <Route path="selling/rep-orders" element={<RepOrdersPage />} />
        <Route path="selling/shop-orders" element={<ShopOrdersPage />} />
        <Route path="selling/pos-orders" element={<PosOrdersPage />} />
        <Route path="selling/returns" element={<ReturnsPage />} />
        <Route path="selling/receipts" element={<ReceiptsPage />} />
        <Route path="selling/price-lists" element={<PriceListsPage />} />
        <Route path="loyalty/members" element={<MembersPage />} />
        <Route path="loyalty/coupons" element={<CouponsPage />} />
        <Route path="loyalty/vouchers" element={<VouchersPage />} />
        <Route path="stock/balances" element={<BalancesPage />} />
        <Route path="stock/places" element={<PlacesPage />} />
        <Route path="stock/places/:branchId/products" element={<PlacementPage />} />
        <Route path="stock/transfers" element={<TransfersPage />} />
        <Route path="stock/trips" element={<TripsPage />} />
        <Route path="stock/documents" element={<StockDocumentsPage />} />
        <Route path="stock/lots" element={<LotsPage />} />
        <Route path="stock/reservations" element={<ReservationsPage />} />
        <Route path="procurement/orders" element={<PurchaseOrdersPage />} />
        <Route path="procurement/reorder" element={<StockLevelsPage />} />
        <Route path="field/visits" element={<VisitsPage />} />
        <Route path="field/reps" element={<RepsPage />} />
        <Route path="b2b/stores" element={<StoresPage />} />
        <Route path="b2b/approvals" element={<StoresPage pending />} />
        <Route path="b2b/zones" element={<ZonesPage />} />
        <Route
          path="regions"
          element={
            <Suspense>
              <RegionsPage />
            </Suspense>
          }
        />
        <Route path="credit/accounts" element={<AccountsPage />} />
        <Route path="credit/moves" element={<MovesPage />} />
        <Route path="settings/b2b" element={<SettingsPage />} />
        <Route path="settings/loyalty" element={<LoyaltySettingsPage />} />
        <Route path="settings/ebarimt" element={<EbarimtSettingsPage />} />
        <Route path="settings/vehicles" element={<VehiclesPage />} />
        {RECORD_ROUTES.map(({ path, contentType, listPath }) => (
          <Route
            key={path}
            path={path}
            element={<RecordRoute contentType={contentType} listPath={listPath} />}
          />
        ))}
        <Route path="*" element={<Navigate to={paths.home} replace />} />
      </Routes>
    </AppLayout>
  );
};
