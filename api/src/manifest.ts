import type { PluginManifest } from '@erxes/core-contract';
import { config } from '#/config.ts';
import { manifestJobs } from '#/jobs.ts';
import { openingTransfer } from '#/modules/stock/opening.ts';
import { PERMISSION_LIST, PERMISSIONS } from '#/permissions.ts';
import { PERMISSION_SETS } from '#/roles.ts';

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
  taxReceipts: 'own',
  scopes: [
    'products:read',
    'products:write',
    'inventories:write',
    'units:read',
    'units:write',
    'users:read',
    'portals:write',
    'payments:read',
    'payments:write',
  ],
  permissions: PERMISSION_LIST,
  permissionSets: PERMISSION_SETS,
  timelines: [{ type: 'retail.order', label: 'Order', permission: PERMISSIONS.orderView }],
  events: [
    {
      type: 'retail.order.cut',
      label: 'Order cut at picking',
      description: 'A gate picked less than an accepted order asked, so the order was cut',
      subject: 'company',
      record: 'Order',
      fields: [
        { key: 'number', label: 'Order number', type: 'text' },
        { key: 'linesCut', label: 'Lines cut', type: 'number' },
        { key: 'total', label: 'New total', type: 'number' },
      ],
    },
    {
      type: 'retail.note.written',
      label: 'Complaint or question written',
      description: 'A driver, keeper or rep wrote to the office about an order or a shop',
      subject: 'company',
      record: 'Order',
      fields: [
        { key: 'orderNumber', label: 'Order number', type: 'text' },
        { key: 'kind', label: 'Kind', type: 'text' },
        { key: 'text', label: 'What they wrote', type: 'text' },
      ],
    },
    {
      type: 'retail.note.answered',
      label: 'Complaint or question answered',
      description: 'The office answered a driver, keeper or rep',
      subject: 'company',
      record: 'Order',
      fields: [
        { key: 'orderNumber', label: 'Order number', type: 'text' },
        { key: 'text', label: 'What they wrote', type: 'text' },
        { key: 'answer', label: 'The answer', type: 'text' },
      ],
    },
  ],
  activityTypes: [
    {
      type: 'retail.order.cut',
      label: 'Order cut at picking',
      icon: 'IconPackage',
      color: '#d97706',
    },
    {
      type: 'retail.note.written',
      label: 'Complaint or question',
      icon: 'IconMessage',
      color: '#dc2626',
    },
    {
      type: 'retail.note.answered',
      label: 'Answer from the office',
      icon: 'IconMessageCheck',
      color: '#16a34a',
    },
  ],
  notificationKinds: [
    {
      kind: 'retail.order.cut',
      label: 'An order was cut at picking',
      description: 'To who took the order',
    },
    {
      kind: 'retail.note.answered',
      label: 'The office answered',
      description: 'To who wrote the complaint or question',
    },
  ],
  jobs: manifestJobs,
  transfer: [openingTransfer],
} satisfies PluginManifest;
