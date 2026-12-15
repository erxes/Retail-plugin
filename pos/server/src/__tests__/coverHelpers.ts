import { afterAll, beforeAll, beforeEach } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import {
  answer,
  config,
  PASSWORD,
  pushed,
  sentBack,
  startRetailApi,
  TOKEN,
  user,
} from './retailApi.ts';
import type { till } from './till.ts';
import { hub } from './till.ts';

// What the cash-up tests share: the stand-in for erxes, a sale, and a cash-up counted up to now.

/**
 * Starts the stand-in for erxes for a test file, and before each test empties the hub and what
 * it was pushed. Returns the stand-in, for a test that takes erxes out of reach.
 */
export const coverSuite = () => {
  const server = startRetailApi();

  beforeAll(async () => {
    await runMigrations();
  });

  beforeEach(async () => {
    answer.status = 200;
    pushed.orders = [];
    pushed.covers = [];
    pushed.refuse.clear();
    sentBack.ids = [];
    sentBack.settled = [];
    await db.delete(poses);
  });

  afterAll(() => {
    server.close();
    sqlite.close();
  });

  return server;
};

export type Api = Awaited<ReturnType<typeof till>>;

type Payment = { cashAmount?: number; paidAmounts?: { type: string; amount: number }[] };

/** Tea is 4,000₮, a latte 8,500₮. */
export const TEA = 400_000;
export const LATTE = 850_000;
export const KHAN = { type: 'khaanCard', title: 'Khan' };
export const GOLOMT = { type: 'golomtCard', title: 'Golomt' };

/** One of the product, paid and settled. */
export const sell = async (api: Api, productId: 'p1' | 'p2', pay: Payment) => {
  const order = await api.orders.save({ items: [{ productId, quantity: 1 }] });

  await api.orders.addPayment({ id: order.id, ...pay });
  await api.orders.settle({ id: order.id });

  return order;
};

/** Orders and cash-ups made a moment apart never share a millisecond. */
export const tick = () => new Promise((done) => setTimeout(done, 5));

/** The cash-up counted up to now. */
export const countNow = async (api: Api, id?: string) => {
  await tick();

  return api.covers.fetchAmounts({ id, endAt: new Date() });
};

/** Each payment type's expected and counted amounts. */
export const partsOf = (cover: {
  details: { paidType: string; expected: number; counted: number }[];
}) => Object.fromEntries(cover.details.map((one) => [one.paidType, [one.expected, one.counted]]));

const signIn = async (email: string) =>
  hub((await hub().auth.login({ posId: 'pos-1', email, password: PASSWORD })).token);

/** The till with a cashier and an admin signed in, at a POS taking these payment types. */
export const shop = async (paymentTypes: object[] = []) => {
  const base = config('Main till', [
    user('cashier-1', 'cashier@shop.test', false),
    user('admin-1', 'admin@shop.test', true),
  ]);

  answer.body = { ...base, pos: { ...base.pos, paymentTypes } };
  await hub().configs.fetch({ token: TOKEN });

  return { cashier: await signIn('cashier@shop.test'), admin: await signIn('admin@shop.test') };
};
