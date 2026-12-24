import {
  type Icon,
  IconArrowBackUp,
  IconArrowsExchange,
  IconBuilding,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconBulb,
  IconCalendarStats,
  IconCalendarTime,
  IconCashRegister,
  IconCategory,
  IconFileInvoice,
  IconGift,
  IconLayoutDashboard,
  IconLock,
  IconMap2,
  IconMapPin,
  IconPackage,
  IconReceipt,
  IconReportAnalytics,
  IconShoppingCart,
  IconStar,
  IconSunrise,
  IconTags,
  IconTicket,
  IconTruck,
  IconTruckDelivery,
  IconUserCheck,
  IconUserCircle,
  IconUsers,
  IconWallet,
  IconWorldPin,
} from '@tabler/icons-react';
import { Collapsible, Sidebar } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useRetailSummary } from '@/dashboard/useRetailSummary.ts';
import { PlaceSwitcher } from '~/components/places.tsx';
import { paths } from './paths.ts';

interface Page {
  to: string;
  icon: Icon;
  label: string;
  count?: number;
}

const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

const Item = ({ to, icon: Icon, label, count }: Page) => {
  const { pathname } = useLocation();

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton render={<Link to={to} />} isActive={isUnder(pathname, to)}>
        <Icon />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count ? <span className="text-xs tabular-nums text-muted-foreground">{count}</span> : null}
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  );
};

/**
 * One kind of work: what is done every day, what is looked at, what is set up once. A section
 * folds away by its label, and opens on its own while one of its pages shows; folded, it sums
 * the counts of its pages.
 */
const Section = ({
  label,
  pages,
  open: openFirst,
}: {
  label: string;
  pages: Page[];
  open?: boolean;
}) => {
  const { pathname } = useLocation();

  const [open, setOpen] = useState(
    Boolean(openFirst) || pages.some((page) => isUnder(pathname, page.to)),
  );

  const count = pages.reduce((sum, page) => sum + (page.count ?? 0), 0);

  return (
    <Sidebar.Group>
      <Collapsible open={open} onOpenChange={setOpen}>
        <Sidebar.GroupLabel>
          <Collapsible.Trigger className="w-full text-left">
            <span className="flex min-w-0 items-center gap-1">
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {!open && count > 0 && <span className="tabular-nums">{count}</span>}
              <Collapsible.TriggerIcon />
            </span>
          </Collapsible.Trigger>
        </Sidebar.GroupLabel>
        <Collapsible.Panel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {pages.map((page) => (
                <Item key={page.to} {...page} />
              ))}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Collapsible.Panel>
      </Collapsible>
    </Sidebar.Group>
  );
};

/** What the warehouse and the office do every day, in the order the day goes. */
const useDailyPages = (): Page[] => {
  const { t } = useTranslation('retail');
  const summary = useRetailSummary().data;

  return [
    { to: paths.today, icon: IconSunrise, label: t('today', 'Today') },
    { to: paths.orders, icon: IconShoppingCart, label: t('orders', 'Orders') },
    { to: paths.trips, icon: IconTruckDelivery, label: t('trips', 'Delivery trips') },
    {
      to: paths.returns,
      icon: IconArrowBackUp,
      label: t('returns', 'Returns'),
      count: summary?.openReturns ?? undefined,
    },
    { to: paths.documents, icon: IconFileInvoice, label: t('stock-documents', 'Stock documents') },
    { to: paths.covers, icon: IconCashRegister, label: t('covers', 'Cash-ups') },
    {
      to: paths.creditAccounts,
      icon: IconWallet,
      label: t('receivables', 'Receivables'),
      count: summary?.overdueCompanies ?? undefined,
    },
    {
      to: paths.visits,
      icon: IconMapPin,
      label: t('store-visits', 'Store visits'),
      count: summary?.openVisits ?? undefined,
    },
    {
      to: paths.approvals,
      icon: IconUserCheck,
      label: t('nav-approvals', 'Stores to approve'),
      count: summary?.pendingStores ?? undefined,
    },
  ];
};

/** What is looked at: the state of stock and money, and the reports. */
const useLookPages = (): Page[] => {
  const { t } = useTranslation('retail');
  const summary = useRetailSummary().data;

  return [
    { to: paths.dashboard, icon: IconLayoutDashboard, label: t('dashboard', 'Dashboard') },
    { to: paths.insights, icon: IconBulb, label: t('insights', 'Insights') },
    {
      to: paths.balances,
      icon: IconBuildingWarehouse,
      label: t('stock-balances', 'Stock balances'),
      count: summary?.belowZero ?? undefined,
    },
    {
      to: paths.lots,
      icon: IconCalendarTime,
      label: t('lots-expiry', 'Lots and expiry'),
      count: summary?.expiring ?? undefined,
    },
    {
      to: paths.reservations,
      icon: IconLock,
      label: t('reservations', 'Reservations'),
      count: summary?.heldOrders ?? undefined,
    },
    {
      to: paths.salesReport,
      icon: IconReportAnalytics,
      label: t('nav-sales-report', 'Sales report'),
    },
    {
      to: paths.monthlyReport,
      icon: IconCalendarStats,
      label: t('monthly-report', 'Monthly report'),
    },
    {
      to: paths.movementReport,
      icon: IconArrowsExchange,
      label: t('movement-report', 'Stock movement'),
    },
    {
      to: paths.receipts,
      icon: IconReceipt,
      label: t('receipts', 'eBarimt receipts'),
      count: summary?.receiptsLeft ?? undefined,
    },
    { to: paths.creditMoves, icon: IconWallet, label: t('credit-moves', 'Credit moves') },
    { to: paths.loyaltyMembers, icon: IconStar, label: t('members-points', 'Members and points') },
    { to: paths.regions, icon: IconMap2, label: t('place-map', 'Map') },
  ];
};

/** What is set up once and changed now and then: the places, the catalog, the people. */
const useSetupPages = (): Page[] => {
  const { t } = useTranslation('retail');

  return [
    { to: paths.places, icon: IconBuildingWarehouse, label: t('places', 'Warehouses and stores') },
    { to: paths.products, icon: IconPackage, label: t('products', 'Products') },
    { to: paths.categories, icon: IconCategory, label: t('product-categories', 'Categories') },
    { to: paths.customers, icon: IconUserCircle, label: t('customers', 'Customers') },
    { to: paths.companies, icon: IconBuilding, label: t('companies', 'Companies') },
    { to: paths.b2bStores, icon: IconBuildingStore, label: t('b2b-stores', 'B2B stores') },
    { to: paths.zones, icon: IconWorldPin, label: t('zones', 'Distribution zones') },
    { to: paths.vehicles, icon: IconTruck, label: t('vehicles', 'Vehicles') },
    { to: paths.reps, icon: IconUsers, label: t('reps', 'Sales reps') },
    { to: paths.priceLists, icon: IconTags, label: t('price-lists', 'Price lists') },
    { to: paths.coupons, icon: IconTicket, label: t('coupons', 'Coupons') },
    { to: paths.vouchers, icon: IconGift, label: t('vouchers', 'Vouchers') },
  ];
};

export const RetailSidebar = () => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Sidebar.Group>
        <Sidebar.GroupLabel>{t('working-place', 'Where I work now')}</Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <PlaceSwitcher />
        </Sidebar.GroupContent>
      </Sidebar.Group>
      <Section label={t('nav-daily', 'Every day')} pages={useDailyPages()} open />
      <Section label={t('nav-look', 'Watch and report')} pages={useLookPages()} />
      <Section label={t('nav-setup', 'Set up')} pages={useSetupPages()} />
    </>
  );
};
