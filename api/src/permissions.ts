import type { PluginManifest } from '@erxes/core-contract';

export const PERMISSIONS = {
  productView: 'retail.product.view',
  productManage: 'retail.product.manage',
  contactView: 'retail.contact.view',
  contactManage: 'retail.contact.manage',
  orderView: 'retail.order.view',
  orderSell: 'retail.order.sell',
  orderReturn: 'retail.order.return',
  orderAccept: 'retail.order.accept',
  priceManage: 'retail.price.manage',
  loyaltyView: 'retail.loyalty.view',
  loyaltyManage: 'retail.loyalty.manage',
  stockView: 'retail.stock.view',
  stockManage: 'retail.stock.manage',
  stockPost: 'retail.stock.post',
  placeManage: 'retail.place.manage',
  pickWork: 'retail.pick.work',
  visitView: 'retail.visit.view',
  visitManage: 'retail.visit.manage',
  visitWork: 'retail.visit.work',
  tripManage: 'retail.trip.manage',
  tripDrive: 'retail.trip.drive',
  b2bView: 'retail.b2b.view',
  b2bManage: 'retail.b2b.manage',
  b2bApprove: 'retail.b2b.approve',
  creditView: 'retail.credit.view',
  creditManage: 'retail.credit.manage',
  settingsManage: 'retail.settings.manage',
} as const;

/** What members can be granted, shown in roles. */
export const PERMISSION_LIST = [
  { action: PERMISSIONS.productView, label: 'See products and categories', group: 'Products' },
  {
    action: PERMISSIONS.productManage,
    label: 'Add, change, archive and delete products and categories',
    group: 'Products',
  },
  { action: PERMISSIONS.contactView, label: 'See customers and companies', group: 'Contacts' },
  {
    action: PERMISSIONS.contactManage,
    label: 'Add, change, archive and delete customers and companies',
    group: 'Contacts',
  },
  {
    action: PERMISSIONS.orderView,
    label: 'See orders, receipts and price lists',
    group: 'Selling',
  },
  {
    action: PERMISSIONS.orderSell,
    label: 'Ring up till sales and take orders',
    group: 'Selling',
  },
  {
    action: PERMISSIONS.orderReturn,
    label: 'Take delivered orders back and cancel open ones',
    group: 'Selling',
  },
  { action: PERMISSIONS.priceManage, label: 'Set price lists', group: 'Selling' },
  {
    action: PERMISSIONS.orderAccept,
    label: 'Accept and cancel orders, and hand ready ones over at the counter',
    group: 'Warehouse',
  },
  {
    action: PERMISSIONS.placeManage,
    label: 'Open warehouses and stores, add gates and place products at them',
    group: 'Warehouse',
  },
  { action: PERMISSIONS.pickWork, label: 'Pick orders at the gates they keep', group: 'Warehouse' },
  {
    action: PERMISSIONS.tripManage,
    label: 'Keep the delivery vehicles, plan trips and load them',
    group: 'Warehouse',
  },
  {
    action: PERMISSIONS.tripDrive,
    label: 'Drive delivery trips: see their orders, deliver them and take their cash',
    group: 'Warehouse',
  },
  {
    action: PERMISSIONS.loyaltyView,
    label: 'See points, coupons and vouchers',
    group: 'Loyalty',
  },
  {
    action: PERMISSIONS.loyaltyManage,
    label: 'Issue coupons and vouchers, and give or take points',
    group: 'Loyalty',
  },
  { action: PERMISSIONS.stockView, label: 'See stock documents and balances', group: 'Stock' },
  {
    action: PERMISSIONS.stockManage,
    label: 'Create and change draft stock documents',
    group: 'Stock',
  },
  { action: PERMISSIONS.stockPost, label: 'Post stock documents to the ledger', group: 'Stock' },
  { action: PERMISSIONS.visitView, label: 'See store visits', group: 'Field team' },
  {
    action: PERMISSIONS.visitManage,
    label: 'Plan, assign and delete store visits',
    group: 'Field team',
  },
  {
    action: PERMISSIONS.visitWork,
    label: 'Check in at a store and fill in its checklist',
    group: 'Field team',
  },
  { action: PERMISSIONS.b2bView, label: 'See B2B stores and zones', group: 'B2B' },
  {
    action: PERMISSIONS.b2bManage,
    label: 'Register B2B stores and manage distribution zones',
    group: 'B2B',
  },
  {
    action: PERMISSIONS.b2bApprove,
    label: 'Approve, reject and block stores, and set their credit',
    group: 'B2B',
  },
  {
    action: PERMISSIONS.creditView,
    label: 'See what companies owe on credit and what they paid back',
    group: 'Credit',
  },
  {
    action: PERMISSIONS.creditManage,
    label: 'Take repayments and set a company’s debt right',
    group: 'Credit',
  },
  {
    action: PERMISSIONS.settingsManage,
    label: 'Change how B2B ordering and loyalty points run',
    group: 'B2B',
  },
] satisfies PluginManifest['permissions'];
