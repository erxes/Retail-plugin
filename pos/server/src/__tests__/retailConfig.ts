import { randomBytes, scryptSync } from 'node:crypto';

// The config the stand-in for the retail API sends a till: a POS, two products and its till users.

export const PASSWORD = 'Till-pass-1';

/** A till password's hash, made as the retail API makes it (api/src/modules/pos/tokens.ts). */
const hash = (password: string) => {
  const salt = randomBytes(16);

  return `scrypt$${salt.toString('base64url')}$${scryptSync(password, salt, 32).toString('base64url')}`;
};

const when = '2026-11-22T00:00:00.000Z';

const product = (id: string, name: string, price: number) => ({
  id,
  code: id,
  name,
  barcodes: [`487${id}`],
  categoryId: 'cat-1',
  unit: 'pcs',
  packSize: null,
  price,
  tiers: [],
  classificationCode: null,
  cityTax: false,
});

const pos = (name: string, configRevision: number) => ({
  id: 'pos-1',
  name,
  branchId: 'store-1',
  adminIds: ['admin-1'],
  cashierIds: ['cashier-1'],
  paymentTypes: [],
  allowTypes: ['take', 'save', 'delivery'],
  beginNumber: null,
  maxSkipNumber: null,
  banFractions: false,
  showRemainder: false,
  checkRemainder: false,
  checkExcludeCategoryIds: [],
  issueEbarimt: false,
  orderPassword: null,
  permissionConfig: {},
  uiOptions: {},
  initialCategoryIds: [],
  configRevision,
  lastSyncedAt: when,
  createdAt: when,
  updatedAt: when,
});

/** A till user with the tests' password. */
export const user = (id: string, email: string, isAdmin: boolean) => ({
  id,
  email,
  fullName: email.split('@')[0] ?? null,
  firstName: null,
  lastName: null,
  isAdmin,
  passwordHash: hash(PASSWORD),
});

/** A config as the retail API sends it, with the given POS name, till users and revision. */
export const config = (
  name = 'Main till',
  users = [user('cashier-1', 'cashier@shop.test', false)],
  revision = 0,
) => ({
  pos: pos(name, revision),
  device: { id: 'device-1', number: 1 },
  currency: 'MNT',
  products: [product('p1', 'Latte', 850_000), product('p2', 'Tea', 400_000)],
  categories: [{ id: 'cat-1', name: 'Drinks', code: 'drinks', parentId: null }],
  users,
  ebarimt: null,
  paymentGateways: [],
});
