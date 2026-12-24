import type { Outputs } from '@retail/pos-server';
import type { Config, Order, Receipt } from '@/lib/types';

const WHEN = new Date('2026-12-01T10:30:00');

type User = Outputs['auth']['currentUser'];

export const CASHIER: User = {
  id: 'cashier-1',
  email: 'cashier@shop.test',
  fullName: 'Кассчин',
  firstName: null,
  lastName: null,
  isAdmin: false,
};

/** Another cashier of the same POS. */
export const COLLEAGUE: User = {
  ...CASHIER,
  id: 'cashier-2',
  email: 'colleague@shop.test',
  fullName: 'Ээлжийн кассчин',
};

/** A POS of the hub, as its list has it. */
export const posOf = (id: string, name: string) => ({ id, name, pulledAt: WHEN });

/** A POS's config as the hub gives it to the till: one product, two cashiers. */
export const configOf = (id: string, name: string): Config => ({
  pos: {
    id,
    name,
    branchId: 'store-1',
    adminIds: [],
    cashierIds: [CASHIER.id, COLLEAGUE.id],
    paymentTypes: [],
    allowTypes: ['take'],
    beginNumber: null,
    maxSkipNumber: null,
    banFractions: false,
    showRemainder: false,
    checkRemainder: false,
    checkExcludeCategoryIds: [],
    issueEbarimt: false,
    orderPassword: false,
    permissionConfig: {},
    uiOptions: {},
    initialCategoryIds: [],
    configRevision: 1,
    lastSyncedAt: WHEN,
    createdAt: WHEN,
    updatedAt: WHEN,
  },
  device: { id: 'device-1', number: 1 },
  currency: 'MNT',
  products: [
    {
      id: 'p1',
      code: '1001',
      name: 'Цэвэр ус',
      barcodes: ['4865000000011'],
      categoryId: null,
      unit: 'ш',
      packSize: null,
      price: 120_000,
      tiers: [],
      classificationCode: null,
      cityTax: false,
    },
  ],
  categories: [],
  users: [CASHIER, COLLEAGUE],
  ebarimt: null,
  paymentGateways: [],
});

export const statusOf = (
  change: Partial<Outputs['sync']['status']> = {},
): Outputs['sync']['status'] => ({
  pending: 0,
  synced: 0,
  refused: [],
  coversWaiting: 0,
  connection: 'online',
  clockOff: null,
  elsewhere: [],
  ...change,
});

/** An order paid in cash, two of the product. */
export const orderOf = (id: string, number: string): Order => ({
  id,
  posId: 'pos-1',
  number,
  status: 'complete',
  type: 'take',
  userId: CASHIER.id,
  description: null,
  dueAt: null,
  buyerType: null,
  buyerId: null,
  buyerName: null,
  billType: null,
  registerNumber: null,
  companyName: null,
  totalAmount: 240_000,
  directDiscount: 0,
  directIsAmount: false,
  coupon: null,
  codesHeld: false,
  cashAmount: 240_000,
  mobileAmount: 0,
  paidAmounts: [],
  deliveryInfo: null,
  returnInfo: null,
  createdAt: WHEN,
  updatedAt: WHEN,
  paidAt: WHEN,
  syncState: 'synced',
  syncError: null,
  syncedAt: WHEN,
  retailId: null,
  items: [
    {
      id: `${id}-1`,
      orderId: id,
      productId: 'p1',
      name: '1001 - Цэвэр ус',
      quantity: 2,
      unitPrice: 120_000,
      discountPercent: 0,
      discount: 0,
      couponDiscount: 0,
      description: null,
      position: 0,
      createdAt: WHEN,
    },
  ],
});

/** The order's tax receipt, as the shop's PosAPI issued it. */
export const receiptOf = (orderId: string): Receipt => ({
  id: `${orderId}-receipt`,
  posId: 'pos-1',
  orderId,
  kind: 'put',
  status: 'success',
  ebarimtId: null,
  returnOfId: null,
  type: 'B2C_RECEIPT',
  registerNumber: null,
  customerTin: null,
  customerName: null,
  consumerNo: null,
  totalAmount: 240_000,
  totalVat: 21_818,
  totalCityTax: 0,
  billId: '000000000000000000000000000000001',
  billDate: '2026-12-01 10:30:00',
  lottery: 'AB 12345678',
  qrData: '1234567890',
  error: null,
  sentAt: WHEN,
  inactiveAt: null,
  createdBy: CASHIER.id,
  createdAt: WHEN,
  updatedAt: WHEN,
});
