import { describe, expect, it } from 'vite-plus/test';
import { OrderActions, OrderDetail } from '@/selling/OrderPanel.tsx';
import { renderAsOwner, standIn } from '~/test/api.tsx';
import { click } from '~/test/render.ts';

const WHEN = new Date('2026-12-15T10:00:00Z');

const LINE = {
  id: 'line-1',
  orderId: 'order-1',
  position: 0,
  productId: 'f485b008-026d-494f-a2e6-a10ba322307c',
  name: '',
  code: null,
  barcode: null,
  unit: 'pcs',
  packSize: null,
  weightGrams: null,
  quantity: 2,
  requestedQuantity: 2,
  receivedQuantity: null,
  unitPrice: 24_000_00,
  discount: 0,
  amount: 48_000_00,
};

const DELIVERED = {
  id: 'order-1',
  number: 'ПО-000001',
  kind: 'pos',
  status: 'delivered',
  branchId: 'branch-1',
  toBranchId: null,
  customerId: null,
  companyId: null,
  currency: 'MNT',
  subtotal: 48_000_00,
  couponDiscount: 0,
  pointsSpent: 0,
  pointsDiscount: 0,
  total: 48_000_00,
  vat: 4_363_64,
  cashAmount: 48_000_00,
  cardAmount: 0,
  mobileAmount: 0,
  creditAmount: 0,
  voucherAmount: 0,
  billType: 'person',
  zoneId: null,
  deliveryDate: null,
  payment: null,
  note: '',
  createdBy: 'owner',
  acceptedAt: null,
  acceptedBy: null,
  readyAt: null,
  shippedAt: WHEN,
  paidAt: WHEN,
  deliveredAt: WHEN,
  deliveredBy: 'owner',
  closedAt: null,
  createdAt: WHEN,
  updatedAt: WHEN,
  lines: [LINE],
};

const DRAFT = { ...DELIVERED, status: 'draft', shippedAt: null, paidAt: null, deliveredAt: null };

/** The stand-in API holds one order, and nothing written or paid about it. */
const holding = (order: typeof DELIVERED | typeof DRAFT) =>
  standIn((path) => (path === 'orders/get' ? order : { items: [], data: [], nextCursor: null }));

const words = (selector: string) =>
  [...document.querySelectorAll(selector)].map((each) => each.textContent?.trim() ?? '');

const header = async (order: typeof DELIVERED | typeof DRAFT) => {
  holding(order);
  await renderAsOwner(<OrderActions contentType="retail:order" contentId="order-1" />);
  await click(document.querySelector('[aria-label="More actions"]'));

  return {
    buttons: words('button').filter(Boolean),
    menu: words('[role="menuitem"]'),
  };
};

describe('an order’s panel', () => {
  it('leaves its header room for its number and the close button: one button, the rest in a menu', async () => {
    await expect(header(DELIVERED)).resolves.toEqual({
      buttons: ['Delivery note'],
      menu: ['Return goods', 'Take back'],
    });
  });

  it('keeps cancelling and deleting a new order in the menu', async () => {
    await expect(header(DRAFT)).resolves.toEqual({
      buttons: ['Accept'],
      menu: ['Cancel order', 'Delete'],
    });
  });

  it('says a product the catalog no longer has was removed, not its id', async () => {
    holding(DELIVERED);
    await renderAsOwner(<OrderDetail contentType="retail:order" contentId="order-1" />);

    expect(document.body.textContent).toContain('Removed product');
    expect(document.body.textContent).not.toContain(LINE.productId);
  });
});
