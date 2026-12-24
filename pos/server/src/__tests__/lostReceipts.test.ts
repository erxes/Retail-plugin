import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { db } from '#/db/client.ts';
import { orders, receipts } from '#/db/schema.ts';
import { startSync } from '#/sync/rounds.ts';
import { sell, TEA } from './coverHelpers.ts';
import { deferred } from './deferred.ts';
import { posApi, resetPosApi, startPosApi, TAXPAYER } from './posApi.ts';
import { pushed } from './retailApi.ts';
import { startSuite } from './suite.ts';
import { type hub, pushAll, till } from './till.ts';

// Tax receipts whose hub stopped, or whose PosAPI never answered: one never sent goes by itself, and
// one that may have been issued is never sent, nor forgotten, without a person knowing.

startSuite();

const shop = await startPosApi();

afterAll(shop.close);

beforeEach(resetPosApi);

type Api = ReturnType<typeof hub>;

const MAYBE_ISSUED =
  'PosAPI хариу өгөөгүй: баримт аль хэдийн гарсан байж магадгүй тул шалгаад дахин илгээнэ үү';

/** The till, its cashier an admin, issuing receipts. */
const issuing = () =>
  till(
    { issueEbarimt: true, adminIds: ['cashier-1'] },
    { ebarimt: { ...TAXPAYER, posApiUrl: shop.url } },
  );

const sellTea = (api: Api) => sell(api, 'p2', { cashAmount: TEA });

const receiptOf = async (api: Api, orderId: string) => {
  const [receipt] = await api.receipts.ofOrder({ orderId });

  if (!receipt) throw new Error('The order has no receipt');

  return receipt;
};

/** The hub started again: its rounds, the first of them at once. */
const startAgain = () => {
  onTestFinished(startSync());
};

/** Leaves an order's receipt as the hub does when its power goes: before it went out, or after. */
const cutOff = async (orderId: string, sentAt: Date | null) => {
  await db
    .update(receipts)
    .set({ status: 'pending', sentAt, billId: null, billDate: null, lottery: null })
    .where(eq(receipts.orderId, orderId));
  await db.update(orders).set({ syncState: 'pending' }).where(eq(orders.id, orderId));
  resetPosApi();
};

describe('a receipt the hub never sent', () => {
  it('goes when the hub starts again, before its order reaches erxes without it', async () => {
    const api = await issuing();
    const { id } = await sellTea(api);

    await cutOff(id, null);
    await pushAll();
    expect(pushed.orders).toEqual([]);

    startAgain();
    await vi.waitFor(async () =>
      expect(await receiptOf(api, id)).toMatchObject({ status: 'success', billId: 'bill-1' }),
    );
    expect(posApi.puts).toHaveLength(1);

    await pushAll();
    expect(pushed.orders).toMatchObject([{ id, receipts: [{ billId: 'bill-1' }] }]);
  });

  it('goes at the hub’s next round too', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    startAgain();

    const api = await issuing();
    const { id } = await sellTea(api);

    await cutOff(id, null);
    vi.advanceTimersByTime(30_000);
    await vi.waitFor(async () =>
      expect(await receiptOf(api, id)).toMatchObject({ status: 'success' }),
    );
  });
});

describe('a receipt left waiting', () => {
  it('goes with its order when the cashier sends what waits', async () => {
    const api = await issuing();
    const { id } = await sellTea(api);

    await cutOff(id, null);
    await api.sync.now();

    expect(pushed.orders).toMatchObject([{ id, receipts: [{ billId: 'bill-1' }] }]);
  });
});

describe('a receipt cut off on its way', () => {
  it('is not sent again by the hub that starts after: it says it may have been issued', async () => {
    const api = await issuing();
    const { id } = await sellTea(api);

    await cutOff(id, new Date());
    startAgain();
    await vi.waitFor(async () =>
      expect(await receiptOf(api, id)).toMatchObject({ status: 'failed', error: MAYBE_ISSUED }),
    );
    expect(posApi.puts).toEqual([]);

    // The cashier looked, and sends it.
    const { id: receiptId } = await receiptOf(api, id);

    await expect(api.receipts.retry({ id: receiptId })).resolves.toMatchObject({
      status: 'success',
    });
  });

  it('says the same when PosAPI’s answer never came, whatever the next try comes to', async () => {
    const api = await issuing();

    posApi.control.cut = true;

    const { id } = await sellTea(api);
    const receipt = await receiptOf(api, id);

    expect(receipt).toMatchObject({ status: 'failed', error: MAYBE_ISSUED, billId: null });

    posApi.control = { refuse: true, cut: false };
    await expect(api.receipts.retry({ id: receipt.id })).resolves.toMatchObject({
      status: 'failed',
      error: `Merchant not registered. ${MAYBE_ISSUED}`,
    });

    posApi.control.refuse = false;
    await expect(api.receipts.retry({ id: receipt.id })).resolves.toMatchObject({
      status: 'success',
      error: null,
    });
  });

  it('leaves a return for a person to do when its order is returned', async () => {
    const api = await issuing();

    posApi.control.cut = true;

    const { id } = await sellTea(api);

    posApi.control.cut = false;
    await expect(api.orders.return({ id, cashAmount: TEA })).resolves.toMatchObject({
      status: 'return',
    });

    const [receipt, giveBack, ...others] = await api.receipts.ofOrder({ orderId: id });
    const byHand = 'Баримт гарсан эсэх нь мэдэгдэхгүй, дугааргүй тул кассаас буцаах боломжгүй';

    expect(others).toEqual([]);
    expect(receipt?.inactiveAt).toBeInstanceOf(Date);
    expect(giveBack).toMatchObject({
      kind: 'return',
      status: 'failed',
      returnOfId: receipt?.id,
      inactiveAt: null,
    });
    expect(giveBack?.error).toContain(byHand);

    // It has no number to give back by, however often it is tried.
    const again = await api.receipts.retry({ id: giveBack?.id ?? '' });

    expect(again).toMatchObject({ status: 'failed' });
    expect(again.error).toContain(byHand);
    expect(posApi.returns).toEqual([]);
  });

  it('is given back once it was sent again and its order returned', async () => {
    const api = await issuing();

    posApi.control.cut = true;

    const { id } = await sellTea(api);

    posApi.control.cut = false;
    await api.receipts.retry({ id: (await receiptOf(api, id)).id });
    await api.orders.return({ id, cashAmount: TEA });

    expect(posApi.returns).toMatchObject([{ id: 'bill-2' }]);
  });
});

describe('a receipt on its way', () => {
  it('holds its order’s return back, and is not sent by anyone else', async () => {
    const { promise, resolve } = deferred();
    const api = await issuing();
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.addPayment({ id: order.id, cashAmount: TEA });
    posApi.control.held = promise;

    const settled = api.orders.settle({ id: order.id });

    await vi.waitFor(() => expect(posApi.puts).toHaveLength(1));
    await expect(api.orders.return({ id: order.id, cashAmount: TEA })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'И-баримт илгээгдэж байна: түр хүлээгээд дахин буцаана уу',
    });
    startAgain();
    resolve();
    await settled;

    expect(await receiptOf(api, order.id)).toMatchObject({ status: 'success', billId: 'bill-1' });
    expect(posApi.puts).toHaveLength(1);
  });
});

describe('a return whose answer never came', () => {
  it('says the receipt may be back already, and can be sent again', async () => {
    const api = await issuing();
    const { id } = await sellTea(api);

    posApi.control.cut = true;
    await api.orders.return({ id, cashAmount: TEA });

    const [, giveBack] = await api.receipts.ofOrder({ orderId: id });

    expect(giveBack).toMatchObject({
      kind: 'return',
      status: 'failed',
      error:
        'PosAPI хариу өгөөгүй: баримт аль хэдийн буцсан байж магадгүй тул шалгаад дахин илгээнэ үү',
    });

    posApi.control.cut = false;
    await expect(api.receipts.retry({ id: giveBack?.id ?? '' })).resolves.toMatchObject({
      status: 'success',
    });
  });
});
