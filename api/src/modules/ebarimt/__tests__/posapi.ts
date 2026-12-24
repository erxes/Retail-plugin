import { vi } from 'vite-plus/test';
import { z } from 'zod';
import { runJob } from '#/jobs.ts';
import type { Client } from '#/test/member.ts';
import { EBARIMT_JOB } from '../queue.ts';

export const POSAPI = 'http://posapi.test';

const config = {
  id: 'cfg-1',
  name: 'Gem',
  isDefault: true,
  status: 'active',
  posApiUrl: POSAPI,
  companyName: 'Gem LLC',
  merchantTin: '37900846788',
  posNo: '1',
  districtCode: '3401',
  branchNo: '001',
  vatPercent: 10,
  cityTaxPercent: 2,
  classificationCode: '2211100',
  rules: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const PutBody = z.object({
  totalAmount: z.number(),
  totalVAT: z.number(),
  totalCityTax: z.number(),
  type: z.string(),
  customerTin: z.string().optional(),
  inactiveId: z.string().optional(),
  receipts: z.array(
    z.object({
      totalAmount: z.number(),
      items: z.array(
        z.object({
          name: z.string(),
          barCode: z.string(),
          barCodeType: z.string(),
          qty: z.number(),
          unitPrice: z.number(),
          totalBonus: z.number(),
          totalVAT: z.number(),
          totalCityTax: z.number(),
          totalAmount: z.number(),
        }),
      ),
    }),
  ),
  payments: z.array(z.object({ code: z.string(), paidAmount: z.number() })),
});

interface Sent {
  method: string;
  url: string;
  body: unknown;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * `down` is never reached; `silent` issues the receipt, but its answer is lost on the way; `garbled`
 * issues it with an answer no database takes.
 */
type PosApi = 'up' | 'refuses' | 'down' | 'silent' | 'garbled';

const failedBy = (words: string) => new TypeError('fetch failed', { cause: new Error(words) });

export const fakeNetwork = ({ posApi = 'up' }: { posApi?: PosApi } = {}) => {
  const sent: Sent[] = [];

  const state = {
    posApi,
    configs: [config],
    /** How many receipts PosAPI has issued. */
    bills: 0,
    /** Holds PosAPI's answers back until it settles. */
    held: Promise.resolve(),
  };

  const posApiAnswer = async (request: Request) => {
    await state.held;

    if (state.posApi === 'down') throw failedBy('connect ECONNREFUSED 127.0.0.1:7080');

    if (request.method === 'DELETE') return new Response(null, { status: 200 });

    if (state.posApi === 'refuses') return json({ status: 'ERROR', message: 'Bad TIN' });

    state.bills += 1;

    if (state.posApi === 'silent') throw failedBy('read ECONNRESET');

    return json({
      status: 'SUCCESS',
      id: `BILL-${state.bills}`,
      date: '2026-12-14 10:00:00',
      lottery: state.posApi === 'garbled' ? 'AA \u0000' : 'AA 12345678',
      qrData: 'qr',
    });
  };

  const handle = async (request: Request) => {
    const { origin, pathname } = new URL(request.url);
    const text = await request.text();
    const body: unknown = text ? JSON.parse(text) : null;

    sent.push({ method: request.method, url: request.url, body });

    if (origin === POSAPI) return posApiAnswer(request);

    if (pathname.endsWith('/ebarimt/configs')) return json({ data: state.configs });

    if (pathname.includes('/ebarimt/companies/'))
      return json({ tin: '12345678901', name: 'Номин Холдинг' });

    if (pathname.endsWith('/ebarimt/receipts/recorded'))
      return json({ receipt: { id: `core-${sent.length}` } });

    return passOn(
      new Request(request.url, {
        method: request.method,
        headers: request.headers,
        body: text || null,
      }),
    );
  };

  // The rest of core (its token, products and stock) answers as the tests' fake core does.
  const passOn = globalThis.fetch;

  vi.stubGlobal('fetch', (input: Request | string | URL, init?: RequestInit) =>
    handle(new Request(input, init)),
  );

  return { sent, state };
};

export const puts = (sent: Sent[]) =>
  sent
    .filter((one) => one.url.startsWith(POSAPI) && one.method === 'POST')
    .map((one) => PutBody.parse(one.body));

export const productsIn = async (client: Client) => ({
  beer: (
    await client.products.create({
      code: 'beer',
      name: 'Чингис шар айраг',
      price: 5600,
      cityTax: true,
      barcode: '4006381333931',
      unit: 'bottle',
    })
  ).id,
  water: (await client.products.create({ code: 'water', name: 'Ус', price: 1100 })).id,
});

export const receiptsOf = async (client: Client, referenceId: string) =>
  (await client.receipts.list({ referenceId })).data.toSorted(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

/** The job core runs a minute after a receipt was made, and again whenever it throws. */
export const runReceiptJob = (orgId: string, receiptId: string) =>
  runJob({
    jobId: `job-${receiptId}`,
    orgId,
    name: EBARIMT_JOB,
    attempt: 1,
    payload: { receiptId },
  });

export const soldOnce = async (client: Client, productId: string, cashAmount: number) =>
  client.orders.checkout({
    kind: 'pos',
    branchId: 'store',
    lines: [{ productId, quantity: 1 }],
    payment: { cashAmount },
  });
