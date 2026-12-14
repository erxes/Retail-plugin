import {
  type Icon,
  IconAddressBook,
  IconApps,
  IconBulb,
  IconBuildingWarehouse,
  IconBuildingStore,
  IconChevronDown,
  IconHeartHandshake,
  IconLayoutDashboard,
  IconMap2,
  IconMapPin,
  IconPackage,
  IconReportAnalytics,
  IconShoppingCart,
  IconTruck,
  IconWallet,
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

const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

const Item = ({ to, icon: Icon, label }: { to: string; icon: Icon; label: string }) => {
  const { pathname } = useLocation();

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton render={<Link to={to} />} isActive={isUnder(pathname, to)}>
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
                isActive={isUnder(pathname, page.to)}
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
      icon: IconWallet,
      label: t('credit-sales', 'Credit'),
      pages: [
        {
          to: paths.creditAccounts,
          label: t('receivables', 'Receivables'),
          count: summary?.overdueCompanies ?? undefined,
        },
        { to: paths.creditMoves, label: t('credit-moves', 'Credit moves') },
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
        { to: paths.reps, label: t('reps', 'Sales reps') },
      ],
    },
    {
      icon: IconHeartHandshake,
      label: t('loyalty-crm', 'Loyalty and CRM'),
      pages: [
        { to: paths.loyaltyMembers, label: t('members-points', 'Members and points') },
        { to: paths.coupons, label: t('coupons', 'Coupons') },
        { to: paths.vouchers, label: t('vouchers', 'Vouchers') },
      ],
    },
  ];
};

const useCatalogModules = () => {
  const { t } = useTranslation('retail');

  return [
    {
      icon: IconPackage,
      label: t('catalog', 'Catalog'),
      pages: [
        { to: paths.products, label: t('products', 'Products') },
        { to: paths.categories, label: t('product-categories', 'Categories') },
      ],
    },
    {
      icon: IconAddressBook,
      label: t('contacts', 'Contacts'),
      pages: [
        { to: paths.customers, label: t('customers', 'Customers') },
        { to: paths.companies, label: t('companies', 'Companies') },
      ],
    },
  ];
};

const useModules = () => {
  const { t } = useTranslation('retail');
  const summary = useRetailSummary().data;

  return [
    ...useCatalogModules(),
    {
      icon: IconTruck,
      label: t('procurement', 'Procurement'),
      pages: [
        {
          to: paths.purchaseOrders,
          label: t('purchase-orders', 'Purchase orders'),
          count: summary?.awaited ?? undefined,
        },
        {
          to: paths.stockLevels,
          label: t('reorder-rules', 'Reorder'),
          count: summary?.toReorder ?? undefined,
        },
      ],
    },
    {
      icon: IconBuildingWarehouse,
      label: t('inventory', 'Inventory'),
      pages: [
        {
          to: paths.balances,
          label: t('stock-balances', 'Stock balances'),
          count: summary?.belowZero ?? undefined,
        },
        { to: paths.documents, label: t('stock-documents', 'Stock documents') },
        {
          to: paths.lots,
          label: t('lots-expiry', 'Lots and expiry'),
          count: summary?.expiring ?? undefined,
        },
        {
          to: paths.reservations,
          label: t('reservations', 'Reservations'),
          count: summary?.heldOrders ?? undefined,
        },
        { to: paths.transfers, label: t('transfers', 'Transfers') },
        { to: paths.trips, label: t('trips', 'Delivery trips') },
        { to: paths.places, label: t('places', 'Warehouses and stores') },
      ],
    },
    {
      icon: IconShoppingCart,
      label: t('selling', 'Selling'),
      pages: [
        { to: paths.pos, label: t('till', 'Till') },
        { to: paths.posOrders, label: t('pos-orders', 'POS orders') },
        { to: paths.repOrders, label: t('rep-orders', 'Sales rep orders') },
        { to: paths.shopOrders, label: t('shop-orders', 'Shop orders') },
        {
          to: paths.returns,
          label: t('returns', 'Returns'),
          count: summary?.openReturns ?? undefined,
        },
        { to: paths.receipts, label: t('receipts', 'eBarimt receipts') },
        { to: paths.priceLists, label: t('price-lists', 'Price lists') },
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
            <Item to={paths.insights} icon={IconBulb} label={t('insights', 'Insights')} />
            <Item to={paths.regions} icon={IconMap2} label={t('branch-map', 'Branch map')} />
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
                { to: paths.salesReport, label: t('sales-report', 'Sales') },
                { to: paths.monthlyReport, label: t('monthly-report', 'Monthly report') },
                { to: paths.movementReport, label: t('movement-report', 'Stock movement') },
              ]}
            />
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </>
  );
};
