import { IconSettings } from '@tabler/icons-react';
import { addPluginStyles, AppLayout, AppLayoutFooterLink, RecordPage } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { SettingsPage } from '@/b2b/SettingsPage.tsx';
import { StoresPage } from '@/b2b/StoresPage.tsx';
import { B2B_STORE_TYPE, ZONE_TYPE } from '@/b2b/useB2b.tsx';
import { ZonesPage } from '@/b2b/ZonesPage.tsx';
import { DashboardPage } from '@/dashboard/DashboardPage.tsx';
import { HomePage } from '@/home/HomePage.tsx';
import { MonthlyReportPage } from '@/reports/MonthlyReportPage.tsx';
import { PurchaseOrdersPage } from '@/purchases/PurchaseOrdersPage.tsx';
import { PURCHASE_ORDER_TYPE } from '@/purchases/usePurchaseOrders.ts';
import { StockLevelsPage } from '@/replenishment/StockLevelsPage.tsx';
import { STOCK_LEVEL_TYPE } from '@/replenishment/useStockLevels.ts';
import { BalancesPage } from '@/stock/BalancesPage.tsx';
import { LotsPage } from '@/stock/LotsPage.tsx';
import { ReservationsPage } from '@/stock/ReservationsPage.tsx';
import { StockDocumentsPage } from '@/stock/StockDocumentsPage.tsx';
import { STOCK_DOCUMENT_TYPE } from '@/stock/useStockDocuments.ts';
import { STORE_VISIT_TYPE } from '@/visits/useVisits.tsx';
import { VisitsPage } from '@/visits/VisitsPage.tsx';
import { registerTranslations } from '~/i18n/i18n.ts';
import { paths } from '~/layout/paths.ts';
import { LanguageSwitch } from '~/layout/LanguageSwitch.tsx';
import { RetailSidebar } from '~/layout/RetailSidebar.tsx';
import { PLUGIN } from '~/orpc.ts';
import css from './styles.css?inline';

addPluginStyles(PLUGIN, css);

registerTranslations();

const RecordRoute = ({ contentType, listPath }: { contentType: string; listPath: string }) => (
  <RecordPage contentType={contentType} contentId={useParams().id ?? ''} listPath={listPath} />
);

export const Retail = () => {
  const { t } = useTranslation('retail');

  return (
    <AppLayout
      id={PLUGIN}
      title={t('retail', 'Retail')}
      sidebar={<RetailSidebar />}
      footer={
        <>
          <AppLayoutFooterLink
            to={paths.settings}
            name={t('settings', 'Settings')}
            icon={IconSettings}
          />
          <LanguageSwitch />
        </>
      }
    >
      <Routes>
        <Route path="home" element={<HomePage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="reports/monthly" element={<MonthlyReportPage />} />
        <Route path="stock/balances" element={<BalancesPage />} />
        <Route path="stock/documents" element={<StockDocumentsPage />} />
        <Route path="stock/lots" element={<LotsPage />} />
        <Route path="stock/reservations" element={<ReservationsPage />} />
        <Route
          path="stock/document/:id"
          element={<RecordRoute contentType={STOCK_DOCUMENT_TYPE} listPath={paths.documents} />}
        />
        <Route path="procurement/orders" element={<PurchaseOrdersPage />} />
        <Route
          path="procurement/order/:id"
          element={
            <RecordRoute contentType={PURCHASE_ORDER_TYPE} listPath={paths.purchaseOrders} />
          }
        />
        <Route path="procurement/reorder" element={<StockLevelsPage />} />
        <Route
          path="procurement/reorder/:id"
          element={<RecordRoute contentType={STOCK_LEVEL_TYPE} listPath={paths.stockLevels} />}
        />
        <Route path="field/visits" element={<VisitsPage />} />
        <Route
          path="field/visit/:id"
          element={<RecordRoute contentType={STORE_VISIT_TYPE} listPath={paths.visits} />}
        />
        <Route path="b2b/stores" element={<StoresPage />} />
        <Route path="b2b/approvals" element={<StoresPage pending />} />
        <Route
          path="b2b/store/:id"
          element={<RecordRoute contentType={B2B_STORE_TYPE} listPath={paths.b2bStores} />}
        />
        <Route path="b2b/zones" element={<ZonesPage />} />
        <Route
          path="b2b/zone/:id"
          element={<RecordRoute contentType={ZONE_TYPE} listPath={paths.zones} />}
        />
        <Route path="settings/b2b" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to={paths.home} replace />} />
      </Routes>
    </AppLayout>
  );
};
