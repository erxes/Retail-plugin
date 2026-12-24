import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  DeviceConnect,
  PushCover,
  ReopenedAck,
  type TillInvoice,
  TillInvoiceCreate,
  TillInvoiceRef,
} from '@retail/api/pos-client';
import express from 'express';
import { z } from 'zod';
import { codeRoutes, resetCodes } from './retailCodes.ts';
import { config } from './retailConfig.ts';

// A stand-in for the retail API's `/pos-client`. It connects a device with the one code it knows
// and answers only the devices it gave a token, as retail does. It listens on a port the system
// picks, so tests run at once on one machine don't meet.

/** The code the web showed for the POS. */
export const CODE = 'K7QF3MWX9P';

/** The devices the stand-in knows, and how it answers the next one that connects. */
export const devices: {
  asked: z.infer<typeof DeviceConnect>[];
  /** The device that used the code: only that one may send it again. */
  usedBy: string | null;
  /** The POS the code is for. */
  posId: string;
  tokens: Set<string>;
  /** The app version each call named. */
  versions: Set<string | undefined>;
  /** `lost`: it takes the code, but its answer never arrives. */
  answer: 'given' | 'lost' | 'too many';
} = {
  asked: [],
  usedBy: null,
  posId: 'pos-1',
  tokens: new Set(),
  versions: new Set(),
  answer: 'given',
};

/**
 * What `/pos-client/config` answers next, and the revision `/pos-client/config/revision` says
 * erxes is at; tests change them.
 */
export const answer: {
  status: number;
  body: unknown;
  revision: number;
  /** Holds the next config asked for back until it resolves. */
  held?: Promise<void>;
} = { status: 200, body: config(), revision: 0 };

const Pushed = z.object({
  orders: z.array(
    z.looseObject({ id: z.string(), status: z.string(), paidAt: z.string().nullable() }),
  ),
});

/**
 * What the hub pushed to `/pos-client/orders` and `/covers`; the orders the stand-in refuses, and
 * the ones that make it refuse the whole push, as retail does with what it can't read.
 */
export const pushed: {
  orders: z.infer<typeof Pushed>['orders'];
  covers: unknown[];
  refuse: Set<string>;
  unreadable: Set<string>;
  /** Core is out of reach: retail can judge none, and fails the push whole. */
  coreDown: boolean;
  /** A proxy in front of retail takes no more orders than these at once. */
  most: number;
  /** How many pushes of orders were open at one moment, at the most. */
  atOnce: number;
  /** Holds the answer to each push of orders back until it resolves. */
  held?: Promise<void>;
} = {
  orders: [],
  covers: [],
  refuse: new Set(),
  unreadable: new Set(),
  coreDown: false,
  most: Infinity,
  atOnce: 0,
};

/** The store's free stock, by product id, that `/pos-client/remainders` answers; tests change it. */
export const stock = new Map<string, number>();

/** The cash-ups the office sent back, by the hub's ids, and the ones the hub said it dealt with. */
export const sentBack: { ids: string[]; settled: string[] } = { ids: [], settled: [] };

/** How the stand-in erxes answers `/pos-client/ping`: up, down (503), or an API without it (404). */
export const erxes: {
  ping: 200 | 404 | 503;
  /** Holds the invoices core made back until it resolves. */
  invoiceHeld?: Promise<void>;
  /** Holds the stock back until it resolves, as it was when it was asked for. */
  stockHeld?: Promise<void>;
} = { ping: 200 };

/** Core's invoices the stand-in made, by id; tests pay them. */
export const coreInvoices = new Map<string, TillInvoice>();

/** The stand-in as it starts: nothing connected, nothing pushed, the config as it is. */
export const resetRetailApi = () => {
  devices.asked = [];
  devices.usedBy = null;
  devices.posId = 'pos-1';
  devices.answer = 'given';
  answer.status = 200;
  answer.body = config();
  answer.revision = 0;
  answer.held = undefined;
  pushed.orders = [];
  pushed.covers = [];
  pushed.coreDown = false;
  pushed.most = Infinity;
  pushed.atOnce = 0;
  pushed.held = undefined;
  sentBack.ids = [];
  sentBack.settled = [];
  erxes.ping = 200;
  erxes.invoiceHeld = undefined;
  erxes.stockHeld = undefined;
  resetCodes();

  for (const kept of [
    devices.tokens,
    devices.versions,
    pushed.refuse,
    pushed.unreadable,
    stock,
    coreInvoices,
  ])
    kept.clear();
};

const routes = express.Router().use(express.json({ limit: '5mb' }));

routes.post('/connect', (req, res) => {
  const asked = DeviceConnect.parse(req.body);

  devices.asked.push(asked);
  devices.versions.add(req.get('x-till-version'));

  if (devices.answer === 'too many') {
    res.status(429).json({ message: 'Too many wrong codes: wait a while' });

    return;
  }

  const code = asked.code.toUpperCase().replace(/[^A-Z\d]/g, '');

  if (code !== CODE || (devices.usedBy && devices.usedBy !== asked.deviceKey)) {
    res.status(400).json({ message: 'This code is wrong or used' });

    return;
  }

  devices.usedBy = asked.deviceKey;

  if (devices.answer === 'lost') {
    req.socket.destroy();

    return;
  }

  const token = `device_${randomBytes(16).toString('hex')}`;

  // The device's token before this one is no good any more.
  devices.tokens.clear();
  devices.tokens.add(token);
  res.json({ token, posId: devices.posId });
});

// Every other call is signed with a token the stand-in gave.
routes.use((req, res, next) => {
  devices.versions.add(req.get('x-till-version'));

  if (devices.tokens.has((req.get('authorization') ?? '').replace('Bearer ', ''))) next();
  else res.status(401).json({ message: 'Unknown device' });
});

routes.get('/config', async (_req, res) => {
  const { held } = answer;

  answer.held = undefined;
  await held;
  res.status(answer.status).json(answer.body);
});

routes.get('/config/revision', (_req, res) => {
  res.status(answer.status).json({ revision: answer.revision });
});

routes.get('/ping', (_req, res) => {
  if (erxes.ping === 200) res.json({ ok: true });
  else res.status(erxes.ping).json({ message: `The stand-in answers ${String(erxes.ping)}` });
});

let open = 0;

routes.post('/orders', async (req, res) => {
  const { orders } = Pushed.parse(req.body);

  if (orders.length > pushed.most) {
    res.status(413).type('html').send('<h1>413 Request Entity Too Large</h1>');

    return;
  }

  if (pushed.coreDown) {
    res.status(503).json({ message: 'erxes products could not be reached. Try again shortly.' });

    return;
  }

  if (orders.some((order) => pushed.unreadable.has(order.id))) {
    res.status(400).json({ message: 'The stand-in can’t read an order' });

    return;
  }

  pushed.orders.push(...orders);
  open += 1;
  pushed.atOnce = Math.max(pushed.atOnce, open);
  await pushed.held;
  open -= 1;
  res.json({
    orders: orders.map((order) =>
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

routes.post('/buyers/search', (_req, res) => {
  res.json({ buyers: [BOLD] });
});

routes.post('/buyers', (_req, res) => {
  res.json(BOLD);
});

/** The one company the stand-in tax office knows. */
export const ACME = { regNo: '1234567', tin: '10000000001', name: 'Acme LLC' };

routes.post('/companies/find', (req, res) => {
  const { no } = z.object({ no: z.string() }).parse(req.body);

  if (no === ACME.regNo) res.json({ tin: ACME.tin, name: ACME.name });
  else res.status(400).json({ message: `No company with registration number ${no}` });
});

routes.get('/remainders', async (_req, res) => {
  const remainders = [...stock].map(([productId, remainder]) => ({ productId, remainder }));

  await erxes.stockHeld;
  res.json({ remainders });
});

routes.use(codeRoutes);

// Checked with the retail API's own schemas, so a cash-up it would refuse fails the push here too.
routes.post('/covers', (req, res) => {
  const cover = PushCover.safeParse(req.body);

  if (!cover.success) {
    res.status(400).json({ message: z.prettifyError(cover.error) });

    return;
  }

  pushed.covers.push(z.unknown().parse(req.body));
  res.json({ id: 'sales-cover' });
});

routes.get('/covers/reopened', (_req, res) => {
  res.json({ ids: sentBack.ids });
});

routes.post('/covers/reopened', (req, res) => {
  const { ids } = ReopenedAck.parse(req.body);

  sentBack.settled.push(...ids);
  sentBack.ids = sentBack.ids.filter((id) => !ids.includes(id));
  res.json({ ok: true });
});

routes.post('/invoices', async (req, res) => {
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
  await erxes.invoiceHeld;
  res.json(invoice);
});

const invoiceRoute = (path: string, change: (invoice: TillInvoice) => TillInvoice) =>
  routes.post(path, (req, res) => {
    const { id } = TillInvoiceRef.parse(req.body);
    const invoice = coreInvoices.get(id);

    if (!invoice) {
      res.status(404).json({ message: 'No such invoice' });

      return;
    }

    coreInvoices.set(id, change(invoice));
    res.json(coreInvoices.get(id));
  });

invoiceRoute('/invoices/check', (invoice) => invoice);

invoiceRoute('/invoices/cancel', (invoice) =>
  invoice.status === 'pending' ? { ...invoice, status: 'cancelled' } : invoice,
);

const server = express()
  .use('/pos-client', routes)
  .use('/apps/retail/pos-client', routes)
  .listen(0, '127.0.0.1');

await once(server, 'listening');

const address = server.address();

if (!address || typeof address === 'string') throw new Error('The stand-in is not on a port');

export const RETAIL_URL = `http://127.0.0.1:${address.port}`;

/** The same retail under a path, as where a shop has one address for everything. */
export const RETAIL_UNDER_PATH = `${RETAIL_URL}/apps/retail`;

/** The stand-in, answering at `RETAIL_URL` until its caller closes it. */
export const startRetailApi = () => server;
