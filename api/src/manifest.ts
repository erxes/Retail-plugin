import type { PluginManifest } from '@erxes/core-contract';
import { config } from '#/config.ts';
import { manifestSubscriptions } from '#/events.ts';
import { manifestJobs } from '#/jobs.ts';
import { PERMISSIONS } from '#/permissions.ts';

const SALES_READS = [
  'sales.deal.view',
  'sales.pos.view',
  'sales.pos_order.view',
  'sales.pricing.view',
  'sales.loyalty.view',
];

export const manifest = {
  title: 'Retail',
  description: 'Жижиглэн худалдаа: бараа, нөөц, касс, үнэ, урамшуулал, анализ',
  version: config.version,
  ui: { remote: 'retail_ui', entry: config.uiEntryUrl },
  api: {
    url: `${config.publicUrl}/api`,
    docs: [
      { audience: 'member', path: '/openapi/member.json' },
      { audience: 'portal', path: '/openapi/portal.json' },
    ],
  },
  scopes: ['products:read', 'units:read', 'inventories:write', 'events:read', 'portals:write'],
  pluginReads: [
    {
      plugin: 'sales',
      permissions: SALES_READS,
      reason:
        'Takes sold POS goods out of stock and shows sales, pricing and loyalty on the dashboard',
    },
  ],
  permissions: [
    { action: PERMISSIONS.stockView, label: 'See stock documents and balances', group: 'Stock' },
    {
      action: PERMISSIONS.stockManage,
      label: 'Create and change draft stock documents',
      group: 'Stock',
    },
    { action: PERMISSIONS.stockPost, label: 'Post stock documents to the ledger', group: 'Stock' },
    { action: PERMISSIONS.purchaseView, label: 'See purchase orders', group: 'Procurement' },
    {
      action: PERMISSIONS.purchaseManage,
      label: 'Create, send and cancel purchase orders',
      group: 'Procurement',
    },
    {
      action: PERMISSIONS.purchaseReceive,
      label: 'Receive purchased goods into stock',
      group: 'Procurement',
    },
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
      action: PERMISSIONS.settingsManage,
      label: 'Change how B2B ordering runs',
      group: 'B2B',
    },
  ],
  permissionSets: [
    {
      key: 'member',
      label: 'Store staff',
      description: 'Sees stock and purchase orders, and prepares stock documents',
      permissions: [PERMISSIONS.stockView, PERMISSIONS.stockManage, PERMISSIONS.purchaseView],
      defaultRoles: ['member'],
    },
    {
      key: 'stock_keeper',
      label: 'Stock keeper',
      description: 'Prepares and posts stock documents, and receives purchased goods',
      permissions: [
        PERMISSIONS.stockView,
        PERMISSIONS.stockManage,
        PERMISSIONS.stockPost,
        PERMISSIONS.purchaseView,
        PERMISSIONS.purchaseReceive,
      ],
    },
    {
      key: 'buyer',
      label: 'Buyer',
      description: 'Orders goods from suppliers and receives them into stock',
      permissions: [
        PERMISSIONS.stockView,
        PERMISSIONS.purchaseView,
        PERMISSIONS.purchaseManage,
        PERMISSIONS.purchaseReceive,
      ],
    },
    {
      key: 'merchandiser',
      label: 'Merchandiser',
      description: 'Visits stores: checks in, goes through the checklist and sees their stock',
      permissions: [PERMISSIONS.stockView, PERMISSIONS.visitView, PERMISSIONS.visitWork],
    },
    {
      key: 'field_manager',
      label: 'Field manager',
      description: 'Plans and assigns store visits and follows how they went',
      permissions: [
        PERMISSIONS.stockView,
        PERMISSIONS.visitView,
        PERMISSIONS.visitManage,
        PERMISSIONS.visitWork,
      ],
    },
    {
      key: 'b2b_sales',
      label: 'B2B sales',
      description: 'Signs up stores and keeps their details and zones up to date',
      permissions: [PERMISSIONS.b2bView, PERMISSIONS.b2bManage],
    },
    {
      key: 'credit_controller',
      label: 'Credit controller',
      description: 'Approves and blocks stores, sets their credit and how B2B ordering runs',
      permissions: [PERMISSIONS.b2bView, PERMISSIONS.b2bApprove, PERMISSIONS.settingsManage],
    },
  ],
  subscriptions: manifestSubscriptions,
  jobs: manifestJobs,
} satisfies PluginManifest;
