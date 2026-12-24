import { answer } from './retailApi.ts';
import { config, user } from './retailConfig.ts';
import { connect, signIn, type till } from './till.ts';

// What the cash-up tests share: a sale, and a cash-up counted up to now.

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

/** The till with a cashier and an admin signed in, at a POS taking these payment types. */
export const shop = async (paymentTypes: object[] = []) => {
  const base = config('Main till', [
    user('cashier-1', 'cashier@shop.test', false),
    user('admin-1', 'admin@shop.test', true),
  ]);

  answer.body = { ...base, pos: { ...base.pos, paymentTypes } };
  await connect();

  return { cashier: await signIn('cashier@shop.test'), admin: await signIn('admin@shop.test') };
};
