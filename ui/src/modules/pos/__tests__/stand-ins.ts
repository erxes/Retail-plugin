import type { Device, Pos } from '@/pos/usePos.ts';

export const WHEN = new Date('2026-12-15T10:00:00Z');

/** A warehouse's POS as the API has it. */
export const POS: Pos = {
  id: 'pos-1',
  name: 'Мөрөн агуулах',
  branchId: 'branch-1',
  adminIds: ['owner'],
  cashierIds: ['cashier'],
  paymentTypes: [{ type: 'card', title: 'Карт' }],
  gatewayIds: [],
  allowTypes: ['take'],
  beginNumber: null,
  maxSkipNumber: null,
  banFractions: false,
  showRemainder: true,
  checkRemainder: false,
  issueEbarimt: false,
  ebarimtId: null,
  orderPassword: null,
  cashierDiscountLimit: 5,
  adminDiscountLimit: 10,
  cashierSeesReport: false,
  lastSyncedAt: null,
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
  deviceCount: 0,
};

/** Its first till: a Windows computer, connected now. */
export const DEVICE: Device = {
  id: 'device-1',
  posId: 'pos-1',
  number: 1,
  platform: 'windows',
  model: 'KASS-1',
  version: '1.0.0',
  createdBy: 'owner',
  createdAt: WHEN,
  connectedAt: WHEN,
  lastSeenAt: WHEN,
  disconnectedAt: null,
  online: true,
};
