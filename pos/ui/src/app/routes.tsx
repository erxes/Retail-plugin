import { Outlet, Route, Routes } from 'react-router';
import { CheckAuth } from '@/modules/auth/checkAuth';
import { Configs } from '@/modules/auth/configs';
import { CoverDetailPage } from '@/modules/cover/CoverDetailPage';
import { CoverPage } from '@/modules/cover/CoverPage';
import { HistoryPage } from '@/modules/history/HistoryPage';
import { OrderLogsPage } from '@/modules/logs/OrderLogsPage';
import { ReceiptPage } from '@/modules/receipt/Receipt';
import { ReportPage } from '@/modules/report/ReportPage';
import { SettingsPage } from '@/modules/settings/SettingsPage';
import { TillLayout } from '@/modules/sidebar/TillLayout';
import { IndexPage } from './IndexPage';

const SignedIn = () => (
  <Configs>
    <CheckAuth>
      <Outlet />
    </CheckAuth>
  </Configs>
);

const TillPages = () => (
  <TillLayout>
    <Outlet />
  </TillLayout>
);

export const AppRoutes = () => (
  <Routes>
    <Route element={<SignedIn />}>
      <Route element={<TillPages />}>
        <Route index element={<IndexPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="order-logs" element={<OrderLogsPage />} />
        <Route path="cover" element={<CoverPage />} />
        <Route path="cover/detail" element={<CoverDetailPage />} />
        <Route path="report" element={<ReportPage />} />
      </Route>
      <Route
        path="settings"
        element={
          <div className="flex h-screen flex-col">
            <SettingsPage />
          </div>
        }
      />
      <Route path="reciept">
        <Route path="ebarimt" element={<ReceiptPage />} />
      </Route>
    </Route>
  </Routes>
);
