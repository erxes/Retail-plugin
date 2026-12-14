import {
  type Icon,
  IconAd2,
  IconAward,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCar,
  IconCashRegister,
  IconChartBar,
  IconGasStation,
  IconLayoutGrid,
  IconPackage,
  IconPercentage,
  IconReceiptRefund,
  IconRoute,
  IconShieldCheck,
  IconShoppingCart,
  IconTruck,
  IconWorld,
} from '@tabler/icons-react';
import { paths } from '~/layout/paths.ts';

export interface CatalogModule {
  key: string;
  label: string;
  path?: string;
}

type Phase = 1 | 2 | 3 | null;

export interface CatalogPlugin {
  key: string;
  label: string;
  icon: Icon;
  phase: Phase;
  modules: CatalogModule[];
}

export interface CatalogGroup {
  key: string;
  label: string;
  plugins: CatalogPlugin[];
}

export const CATALOG: CatalogGroup[] = [
  {
    key: 'group-supply',
    label: 'Products and supply',
    plugins: [
      {
        key: 'plugin-pim',
        label: 'Products',
        icon: IconPackage,
        phase: 1,
        modules: [
          { key: 'module-products', label: 'Products and categories', path: paths.products },
          { key: 'module-variants', label: 'Variants' },
          { key: 'module-barcodes', label: 'Barcodes and SKUs' },
        ],
      },
      {
        key: 'plugin-procurement',
        label: 'Procurement',
        icon: IconTruck,
        phase: 1,
        modules: [
          { key: 'module-purchase-orders', label: 'Purchase orders', path: paths.purchaseOrders },
          { key: 'module-reorder', label: 'Reorder rules', path: paths.stockLevels },
          { key: 'module-suppliers', label: 'Suppliers', path: paths.companies },
        ],
      },
      {
        key: 'plugin-inventory',
        label: 'Inventory',
        icon: IconBuildingWarehouse,
        phase: 1,
        modules: [
          { key: 'module-balances', label: 'Stock balances', path: paths.balances },
          { key: 'module-documents', label: 'Stock documents', path: paths.documents },
          { key: 'module-places', label: 'Warehouses, gates and stores', path: paths.places },
          { key: 'module-placement', label: 'Product placement at gates', path: paths.places },
          { key: 'module-transfers', label: 'Transfers between places', path: paths.transfers },
          { key: 'module-lots', label: 'Lots and expiry dates', path: paths.lots },
          { key: 'module-reservations', label: 'Reservations', path: paths.reservations },
        ],
      },
    ],
  },
  {
    key: 'group-selling',
    label: 'Selling',
    plugins: [
      {
        key: 'plugin-oms',
        label: 'Orders (OMS)',
        icon: IconRoute,
        phase: 1,
        modules: [
          { key: 'module-rep-orders', label: 'Orders: accept, pick, ship', path: paths.repOrders },
          { key: 'module-reps', label: 'Sales and brand reps', path: paths.reps },
          { key: 'module-b2b-stores', label: 'B2B stores and credit', path: paths.b2bStores },
          { key: 'module-approvals', label: 'Store approvals', path: paths.approvals },
          { key: 'module-receivables', label: 'Receivables', path: paths.creditAccounts },
          { key: 'module-routing', label: 'Distribution zones', path: paths.zones },
          { key: 'module-trips', label: 'Delivery trips, filled by zone', path: paths.trips },
          { key: 'module-fleet', label: 'Vehicles and their capacity', path: paths.vehicles },
        ],
      },
      {
        key: 'plugin-pos',
        label: 'POS',
        icon: IconCashRegister,
        phase: 1,
        modules: [
          { key: 'module-till', label: 'Till', path: paths.pos },
          { key: 'module-pos-registers', label: 'POS orders', path: paths.posOrders },
          { key: 'module-pos-receipts', label: 'eBarimt receipts', path: paths.receipts },
        ],
      },
      {
        key: 'plugin-ecommerce',
        label: 'E-commerce',
        icon: IconShoppingCart,
        phase: 2,
        modules: [
          { key: 'module-storefront', label: 'Storefront' },
          { key: 'module-shop-orders', label: 'Shop app orders (portal)', path: paths.shopOrders },
        ],
      },
      {
        key: 'plugin-returns',
        label: 'Returns',
        icon: IconReceiptRefund,
        phase: 2,
        modules: [{ key: 'module-return-requests', label: 'Return requests', path: paths.returns }],
      },
    ],
  },
  {
    key: 'group-customers',
    label: 'Customers and loyalty',
    plugins: [
      {
        key: 'plugin-loyalty',
        label: 'Loyalty and CRM',
        icon: IconAward,
        phase: 1,
        modules: [
          { key: 'module-customers', label: 'Customers and stores', path: paths.customers },
          { key: 'module-loyalty', label: 'Members and points', path: paths.loyaltyMembers },
          { key: 'module-coupons', label: 'Coupons', path: paths.coupons },
          { key: 'module-vouchers', label: 'Vouchers', path: paths.vouchers },
          { key: 'module-automations', label: 'Automations', path: paths.coreAutomations },
          { key: 'module-broadcasts', label: 'Push and broadcasts', path: paths.coreBroadcasts },
        ],
      },
      {
        key: 'plugin-pricing',
        label: 'Pricing and promotions',
        icon: IconPercentage,
        phase: 1,
        modules: [{ key: 'module-price-lists', label: 'Price lists', path: paths.priceLists }],
      },
    ],
  },
  {
    key: 'group-field',
    label: 'Field team',
    plugins: [
      {
        key: 'plugin-store-ops',
        label: 'Store operations',
        icon: IconBuildingStore,
        phase: 2,
        modules: [
          { key: 'module-merch-visits', label: 'Merchandiser visits', path: paths.visits },
          { key: 'module-tasks', label: 'Tasks and checklists', path: paths.visits },
        ],
      },
      {
        key: 'plugin-planogram',
        label: 'Planogram',
        icon: IconLayoutGrid,
        phase: 3,
        modules: [{ key: 'module-shelves', label: 'Shelves and layout' }],
      },
    ],
  },
  {
    key: 'group-command',
    label: 'Command center',
    plugins: [
      {
        key: 'plugin-analytics',
        label: 'Analytics and AI',
        icon: IconChartBar,
        phase: 2,
        modules: [
          { key: 'module-dashboard', label: 'Dashboard', path: paths.dashboard },
          { key: 'module-monthly-report', label: 'Monthly report', path: paths.monthlyReport },
          { key: 'module-movement-report', label: 'Stock movement', path: paths.movementReport },
          { key: 'module-sales-analytics', label: 'Sales', path: paths.salesReport },
        ],
      },
      {
        key: 'plugin-loss',
        label: 'Loss prevention',
        icon: IconShieldCheck,
        phase: 3,
        modules: [{ key: 'module-audits', label: 'Audits' }],
      },
    ],
  },
  {
    key: 'group-later',
    label: 'Later',
    plugins: [
      {
        key: 'plugin-marketplace',
        label: 'Marketplace',
        icon: IconWorld,
        phase: 3,
        modules: [{ key: 'module-channels', label: 'Sales channels' }],
      },
      {
        key: 'plugin-media',
        label: 'Retail media',
        icon: IconAd2,
        phase: 3,
        modules: [{ key: 'module-signage', label: 'Digital signage' }],
      },
      {
        key: 'plugin-automotive',
        label: 'Automotive',
        icon: IconCar,
        phase: null,
        modules: [{ key: 'module-vehicles', label: 'Vehicles and workshop' }],
      },
      {
        key: 'plugin-fuel',
        label: 'Fuel retail',
        icon: IconGasStation,
        phase: null,
        modules: [{ key: 'module-pumps', label: 'Pumps and tanks' }],
      },
    ],
  },
];
