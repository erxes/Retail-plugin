import { randomBytes, scryptSync } from 'node:crypto';
import {
  PushCover,
  ReopenedAck,
  type TillInvoice,
  TillInvoiceCreate,
  TillInvoiceRef,
} from '@retail/api/pos-client';
import express from 'express';
import { z } from 'zod';

// A stand-in for the retail API's `/pos-client/config`, on the port vite.config.ts gives the hub.

export const TOKEN = `pos_${'a'.repeat(43)}`;
export const PASSWORD = 'Till-pass-1';

const hash = (password: string) => {
  const salt = randomBytes(16);

  return `scrypt$${salt.toString('base64url')}$${scryptSync(password, salt, 32).toString('base64url')}`;
};

const when = '2026-11-22T00:00:00.000Z';

const product = (id: string, name: string, price: number) => ({
  id,
  code: id,
  name,
  barcode: null,
  categoryId: 'cat-1',
  unit: 'pcs',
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
  currency: 'MNT',
  products: [product('p1', 'Latte', 850_000), product('p2', 'Tea', 400_000)],
  categories: [{ id: 'cat-1', name: 'Drinks', code: 'drinks', parentId: null }],
  users,
  settingsUrl: 'http://erxes.test/retail/settings/pos/pos-1',
  ebarimt: null,
  paymentGateways: [],
});

/**
 * What `/pos-client/config` answers next, and the revision `/pos-client/config/revision` says
 * erxes is at; tests change them.
 */
export const answer: { status: number; body: unknown; revision: number } = {
  status: 200,
  body: config(),
  revision: 0,
};

const Pushed = z.object({
  orders: z.array(
    z.looseObject({ id: z.string(), status: z.string(), paidAt: z.string().nullable() }),
  ),
});

/** What the hub pushed to `/pos-client/orders` and `/covers`, and orders the fake refuses. */
export const pushed: {
  orders: z.infer<typeof Pushed>['orders'];
  covers: unknown[];
  refuse: Set<string>;
} = { orders: [], covers: [], refuse: new Set() };

const app = express().use(express.json());

app.post('/pos-client/orders', (req, res) => {
  const body = Pushed.parse(req.body);

  pushed.orders.push(...body.orders);
  res.json({
    orders: body.orders.map((order) =>
      pushed.refuse.has(order.id)
        ? { clientId: order.id, error: 'Refused by the fake' }
        : { clientId: order.id, id: `retail-${order.id}` },
    ),
  });
});

const BOLD = {
  id: 'cust-1',
  kind: 'customer',
  name: 'Bold',
  phone: '99112233',
  email: null,
  code: null,
};

app.post('/pos-client/buyers/search', (_req, res) => {
  res.json({ buyers: [BOLD] });
});

app.post('/pos-client/buyers', (_req, res) => {
  res.json(BOLD);
});

/** The one company the stand-in tax office knows. */
export const ACME = { regNo: '1234567', tin: '10000000001', name: 'Acme LLC' };

app.post('/pos-client/companies/find', (req, res) => {
  const { no } = z.object({ no: z.string() }).parse(req.body);

  if (no === ACME.regNo) res.json({ tin: ACME.tin, name: ACME.name });
  else res.status(400).json({ message: `No company with registration number ${no}` });
});

/** The store's free stock, by product id, that `/pos-client/remainders` answers; tests change it. */
export const stock = new Map<string, number>();

app.post('/pos-client/remainders', (req, res) => {
  const { productIds } = z.object({ productIds: z.array(z.string()) }).parse(req.body);

  res.json({
    remainders: productIds.flatMap((productId) => {
      const remainder = stock.get(productId);

      return remainder === undefined ? [] : [{ productId, remainder }];
    }),
  });
});

// Checked with the retail API's own schemas, so a cash-up it would refuse fails the push here too.
app.post('/pos-client/covers', (req, res) => {
  const cover = PushCover.safeParse(req.body);

  if (!cover.success) {
    res.status(400).json({ message: z.prettifyError(cover.error) });

    return;
  }

  pushed.covers.push(z.unknown().parse(req.body));
  res.json({ id: 'sales-cover' });
});

/** The cash-ups the office sent back, by the hub's ids, and the ones the hub said it dealt with. */
export const sentBack: { ids: string[]; settled: string[] } = { ids: [], settled: [] };

app.get('/pos-client/covers/reopened', (_req, res) => {
  res.json({ ids: sentBack.ids });
});

app.post('/pos-client/covers/reopened', (req, res) => {
  const { ids } = ReopenedAck.parse(req.body);

  sentBack.settled.push(...ids);
  sentBack.ids = sentBack.ids.filter((id) => !ids.includes(id));
  res.json({ ok: true });
});

/** How the stand-in erxes answers `/pos-client/ping`: up, down (503), or an API without it (404). */
export const erxes: { ping: 200 | 404 | 503 } = { ping: 200 };

app.get('/pos-client/ping', (_req, res) => {
  if (erxes.ping === 200) res.json({ ok: true });
  else res.status(erxes.ping).json({ message: `The stand-in answers ${String(erxes.ping)}` });
});

/** A route only the tests' POS token opens, as the retail API refuses any other. */
const signed =
  (send: (res: express.Response) => void) => (req: express.Request, res: express.Response) => {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.status(401).json({ message: 'Unknown POS token: set the POS up again in erxes' });

      return;
    }

    send(res);
  };

app.get(
  '/pos-client/config',
  signed((res) => {
    res.status(answer.status).json(answer.body);
  }),
);

app.get(
  '/pos-client/config/revision',
  signed((res) => {
    res.status(answer.status).json({ revision: answer.revision });
  }),
);

/** Core's invoices the stand-in made, by id; tests pay them. */
export const coreInvoices = new Map<string, TillInvoice>();

app.post('/pos-client/invoices', (req, res) => {
  const asked = TillInvoiceCreate.parse(req.body);
  const id = `invoice-${coreInvoices.size + 1}`;

  const invoice: TillInvoice = {
    id,
    gatewayId: asked.gatewayId,
    status: 'pending',
    amount: asked.amount,
    currency: 'MNT',
    paidAmount: null,
    payment: {
      qrText: `qr:${id}`,
      qrImage: null,
      shortUrl: `https://pay.test/${id}`,
      links: [{ name: 'Khan bank', logo: null, link: `khanbank://pay/${id}` }],
      inApp: null,
      bankTransfer: null,
    },
  };

  coreInvoices.set(id, invoice);
  res.json(invoice);
});

const invoiceRoute = (path: string, change: (invoice: TillInvoice) => TillInvoice) =>
  app.post(path, (req, res) => {
    const { id } = TillInvoiceRef.parse(req.body);
    const invoice = coreInvoices.get(id);

    if (!invoice) {
      res.status(404).json({ message: 'No such invoice' });

      return;
    }

    coreInvoices.set(id, change(invoice));
    res.json(coreInvoices.get(id));
  });

invoiceRoute('/pos-client/invoices/check', (invoice) => invoice);

invoiceRoute('/pos-client/invoices/cancel', (invoice) =>
  invoice.status === 'pending' ? { ...invoice, status: 'cancelled' } : invoice,
);

export const startRetailApi = () => app.listen(29_417, '127.0.0.1');
