import {
  type Icon,
  IconApps,
  IconBuildingWarehouse,
  IconBuildingStore,
  IconChevronDown,
  IconHeartHandshake,
  IconLayoutDashboard,
  IconMapPin,
  IconReportAnalytics,
  IconShoppingCart,
  IconTruck,
} from '@tabler/icons-react';
import { cn, Sidebar } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useRetailSummary } from '@/dashboard/useRetailSummary.ts';
import { paths } from './paths.ts';

interface Page {
  to: string;
  label: string;
  count?: number;
}

const Item = ({ to, icon: Icon, label }: { to: string; icon: Icon; label: string }) => {
  const { pathname } = useLocation();

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton render={<Link to={to} />} isActive={pathname.startsWith(to)}>
        <Icon />
        <span>{label}</span>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  );
};

const Module = ({ icon: Icon, label, pages }: { icon: Icon; label: string; pages: Page[] }) => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(true);
  const count = pages.reduce((sum, page) => sum + (page.count ?? 0), 0);

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Icon />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {!open && count > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
        )}
        <IconChevronDown
          className={cn('size-4 text-muted-foreground transition-transform', !open && '-rotate-90')}
        />
      </Sidebar.MenuButton>
      {open && (
        <Sidebar.Sub>
          {pages.map((page) => (
            <Sidebar.SubItem key={page.to}>
              <Sidebar.SubButton
                render={<Link to={page.to} />}
                isActive={pathname.startsWith(page.to)}
              >
                <span className="min-w-0 flex-1 truncate">{page.label}</span>
                {page.count ? (
                  <span className="text-xs tabular-nums text-muted-foreground">{page.count}</span>
                ) : null}
              </Sidebar.SubButton>
            </Sidebar.SubItem>
          ))}
        </Sidebar.Sub>
      )}
    </Sidebar.MenuItem>
  );
};

const useCustomerModules = () => {
  const { t } = useTranslation('retail');
  const summary = useRetailSummary().data;

  return [
    {
      icon: IconBuildingStore,
      label: t('b2b', 'B2B'),
      pages: [
        { to: paths.b2bStores, label: t('b2b-stores', 'B2B stores') },
        {
          to: paths.approvals,
          label: t('approvals', 'Approvals'),
          count: summary?.pendingStores ?? undefined,
        },
        { to: paths.zones, label: t('zones', 'Distribution zones') },
      ],
    },
    {
      icon: IconMapPin,
      label: t('field-team', 'Field team'),
      pages: [
        {
          to: paths.visits,
          label: t('store-visits', 'Store visits'),
          count: summary?.openVisits ?? undefined,
        },
      ],
    },
    {
      icon: IconHeartHandshake,
      label: t('loyalty-crm', 'Loyalty and CRM'),
      pages: [
        { to: paths.coreContacts, label: t('customers-stores', 'Customers and stores') },
        { to: paths.salesLoyalty, label: t('members-points', 'Members and points') },
        { to: paths.salesCoupons, label: t('coupons', 'Coupons') },
        { to: paths.salesVouchers, label: t('vouchers', 'Vouchers') },
      ],
    },
  ];
};

const useModules = () => {
  const { t } = useTranslation('retail');
  const summary = useRetailSummary().data;

  return [
    {
      icon: IconTruck,
      label: t('procurement', 'Procurement'),
      pages: [
        {
          to: paths.purchaseOrders,
          label: t('purchase-orders', 'Purchase orders'),
          count: summary?.awaited ?? undefined,
        },
        { to: paths.stockLevels, label: t('reorder-rules', 'Reorder'), count: summary?.toReorder },
        { to: paths.coreCompanies, label: t('suppliers', 'Suppliers') },
      ],
    },
    {
      icon: IconBuildingWarehouse,
      label: t('inventory', 'Inventory'),
      pages: [
        {
          to: paths.balances,
          label: t('stock-balances', 'Stock balances'),
          count: summary?.belowZero,
        },
        { to: paths.documents, label: t('stock-documents', 'Stock documents') },
        {
          to: paths.lots,
          label: t('lots-expiry', 'Lots and expiry'),
          count: summary?.expiring,
        },
        {
          to: paths.reservations,
          label: t('reservations', 'Reservations'),
          count: summary?.heldOrders,
        },
        { to: paths.coreStructure, label: t('branches', 'Branches and warehouses') },
      ],
    },
    {
      icon: IconShoppingCart,
      label: t('selling', 'Selling'),
      pages: [
        { to: paths.salesDeals, label: t('rep-orders', 'Sales rep orders') },
        { to: paths.salesPosList, label: t('pos', 'POS') },
        { to: paths.salesReceipts, label: t('receipts', 'eBarimt receipts') },
        { to: paths.salesPricing, label: t('price-plans', 'Price plans') },
      ],
    },
    ...useCustomerModules(),
  ];
};

export const RetailSidebar = () => {
  const { t } = useTranslation('retail');
  const modules = useModules();

  return (
    <>
      <Sidebar.Group>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            <Item
              to={paths.dashboard}
              icon={IconLayoutDashboard}
              label={t('dashboard', 'Dashboard')}
            />
            <Item to={paths.home} icon={IconApps} label={t('all-modules', 'All modules')} />
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
      <Sidebar.Group>
        <Sidebar.GroupLabel>{t('modules', 'Modules')}</Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {modules.map((module) => (
              <Module key={module.label} {...module} />
            ))}
            <Module
              icon={IconReportAnalytics}
              label={t('reports', 'Reports')}
              pages={[
                { to: paths.monthlyReport, label: t('monthly-report', 'Monthly report') },
                { to: paths.coreReports, label: t('custom-reports', 'Custom reports') },
              ]}
            />
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </>
  );
};
