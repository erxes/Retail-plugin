import { afterAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { countNow, LATTE, partsOf, shop, TEA } from './coverHelpers.ts';
import { posApi, resetPosApi, startPosApi, TAXPAYER } from './posApi.ts';
import { stock } from './retailApi.ts';
import { slowDown } from './slowDevice.ts';
import { startSuite } from './suite.ts';
import { type hub, till } from './till.ts';

startSuite();

const posApiServer = await startPosApi();

afterAll(posApiServer.close);

beforeEach(resetPosApi);

type Api = ReturnType<typeof hub>;

const tea = (api: Api) => api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

/** How each of the calls ended: `done`, or what it was refused with. */
const outcomes = (calls: Promise<unknown>[]) =>
  Promise.all(
    calls.map((call) =>
      call.then(
        () => 'done',
        (error: unknown) => (error instanceof Error ? error.message : 'failed'),
      ),
    ),
  );

describe('a sale closed twice at once', () => {
  it('has one tax receipt, and takes its goods off the stock once', async () => {
    const api = await till(
      { issueEbarimt: true, showRemainder: true },
      { ebarimt: { ...TAXPAYER, posApiUrl: posApiServer.url } },
    );

    stock.set('p2', 10);
    await api.remainders.refetch();

    const order = await tea(api);

    await api.orders.addPayment({ id: order.id, cashAmount: TEA });
    slowDown();

    const pressed = await outcomes([1, 2, 3].map(() => api.orders.settle({ id: order.id })));

    expect(pressed.toSorted()).toEqual([
      'done',
      'Захиалга төлөгдсөн байна',
      'Захиалга төлөгдсөн байна',
    ]);
    expect(posApi.puts).toHaveLength(1);
    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toHaveLength(1);
    expect(await api.remainders.list()).toMatchObject({ items: [{ remainder: 9 }] });
  });
});

describe('payments that come at once', () => {
  it('never come to more than the order', async () => {
    const api = await till();
    const order = await tea(api);

    slowDown();

    const typed = await outcomes(
      [1, 2, 3].map(() => api.orders.addPayment({ id: order.id, cashAmount: TEA / 2 })),
    );

    expect(typed.filter((one) => one === 'done')).toHaveLength(2);
    expect(await api.orders.detail({ id: order.id })).toMatchObject({ cashAmount: TEA });
  });

  it('are added once, though one is sent again because its answer was lost', async () => {
    const api = await till();
    const order = await tea(api);
    const half = { id: order.id, cashAmount: TEA / 2 };

    const twice = await outcomes([
      api.orders.addPayment({ ...half, paidBefore: 0 }),
      api.orders.addPayment({ ...half, paidBefore: 0 }),
    ]);

    expect(twice).toEqual([
      'done',
      'Төлбөр аль хэдийн бүртгэгдсэн байна: төлсөн дүнг шалгаад, үлдэгдэл байвал түүнийг авна уу',
    ]);
    // The page sees it now, and the rest is another payment.
    await expect(api.orders.addPayment({ ...half, paidBefore: TEA / 2 })).resolves.toMatchObject({
      cashAmount: TEA,
    });
  });

  it('are for the cart as it is, though it is saved again as the sale is closed', async () => {
    const api = await till();

    slowDown();

    for (const first of ['settle', 'save']) {
      const order = await tea(api);

      await api.orders.addPayment({ id: order.id, cashAmount: TEA });

      const settle = () => api.orders.settle({ id: order.id });

      const save = () =>
        api.orders.save({ id: order.id, items: [{ productId: 'p1', quantity: 1 }] });

      await outcomes(first === 'settle' ? [settle(), save()] : [save(), settle()]);

      const after = await api.orders.detail({ id: order.id });

      expect(after.paidAt === null || after.cashAmount === after.totalAmount).toBe(true);
    }
  });
});

describe('a sale one cashier kept and another took the money for', () => {
  it('is in the cash-up of who took the money', async () => {
    const { cashier, admin } = await shop();

    const kept = await cashier.orders.save({
      type: 'save',
      items: [{ productId: 'p2', quantity: 1 }],
    });

    await admin.orders.addPayment({ id: kept.id, cashAmount: TEA });

    expect(await admin.orders.settle({ id: kept.id })).toMatchObject({ userId: 'admin-1' });
    expect(partsOf(await countNow(admin))).toEqual({ cash: [TEA, 0] });
    expect(partsOf(await countNow(cashier))).toEqual({});
  });
});

describe('a new order the page gave its id', () => {
  const newId = '0194f1a0-7c1e-7b3a-9f43-2a5b8c1d0e6f';

  it('is one order, however often it is sent, as it was sent last', async () => {
    const api = await till({ showRemainder: true, checkRemainder: true });

    stock.set('p2', 2);
    await api.remainders.refetch();

    const cart = { newId, items: [{ id: 'line-1', productId: 'p2', quantity: 2 }] };

    slowDown();

    // Its answer was lost, or the button was pressed twice.
    const [first, again] = await Promise.all([api.orders.save(cart), api.orders.save(cart)]);

    expect(first).toMatchObject({ id: newId, totalAmount: 2 * TEA });
    expect(again).toMatchObject({ id: newId, number: first.number });

    const changed = await api.orders.save({ newId, items: [{ productId: 'p2', quantity: 1 }] });

    expect(changed).toMatchObject({ id: newId, number: first.number, totalAmount: TEA });
    expect(await api.orders.list({})).toMatchObject({ total: 1 });
  });

  it('is not changed once it was paid', async () => {
    const api = await till();

    await api.orders.save({ newId, items: [{ productId: 'p1', quantity: 1 }] });
    await api.orders.addPayment({ id: newId, cashAmount: LATTE });
    await api.orders.settle({ id: newId });

    await expect(
      api.orders.save({ newId, items: [{ productId: 'p2', quantity: 1 }] }),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: 'Төлөгдсөн захиалгыг засахгүй' });
  });
});
