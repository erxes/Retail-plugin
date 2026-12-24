import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { db } from '#/db/client.ts';
import { orders } from '#/db/schema.ts';
import { pushed, sentBack } from './retailApi.ts';
import {
  type Api,
  countNow,
  GOLOMT,
  KHAN,
  LATTE,
  partsOf,
  sell,
  shop,
  TEA,
  tick,
} from './coverHelpers.ts';
import { startSuite } from './suite.ts';
import { pushAll, till } from './till.ts';

const server = startSuite();

/** Books a settlement asked of Khan's terminal, or keeps its answer. */
const ask = (api: Api, id: string, resultId: string, response: string | null = null) =>
  api.covers.terminalResult({ id, resultId, bank: 'khaanCard', response });

const resultsOf = (cover: Awaited<ReturnType<typeof ask>>, bank = 'khaanCard') =>
  cover.details.find((one) => one.paidType === bank)?.terminalResults;

const tomorrow = () => new Date(Date.now() + 86_400_000);

describe('a bank terminal’s settlement', () => {
  it('is booked before the terminal is called, then keeps its answer once', async () => {
    const api = await till({ paymentTypes: [KHAN, GOLOMT] });
    const cover = await countNow(api);

    // A bank's card type is counted though nothing was sold by it: it still has to settle.
    expect(cover.details.map((one) => one.paidType)).toEqual(['khaanCard', 'golomtCard']);

    await expect(ask(api, cover.id, 'r1', '{"settled":true}')).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    expect(resultsOf(await ask(api, cover.id, 'r1'))).toMatchObject([{ id: 'r1' }]);
    expect(resultsOf(await ask(api, cover.id, 'r1'))).toHaveLength(1);

    // Still out, it holds the cash-up back.
    await expect(api.covers.confirm({ id: cover.id })).rejects.toMatchObject({ code: 'CONFLICT' });

    const answered = await ask(api, cover.id, 'r1', '{"settled":true}');

    expect(resultsOf(answered)).toMatchObject([{ id: 'r1', response: '{"settled":true}' }]);
    expect(resultsOf(await ask(api, cover.id, 'r1', '{"settled":true}'))).toHaveLength(1);
    await expect(ask(api, cover.id, 'r1', '{"settled":false}')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(
      api.covers.terminalResult({
        id: cover.id,
        resultId: 'r1',
        bank: 'golomtCard',
        response: null,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    // Khan's has settled; Golomt's, which the POS takes too, hasn't yet.
    const refusal: unknown = await api.covers
      .confirm({ id: cover.id })
      .catch((error: unknown) => error);

    expect(refusal).toMatchObject({ code: 'CONFLICT' });
    expect(String(refusal)).toContain('golomtCard');
  });

  it('stays with its bank through later fetches and saves, and goes to erxes', async () => {
    const api = await till({ paymentTypes: [KHAN, GOLOMT] });
    const cover = await countNow(api);

    await ask(api, cover.id, 'r1');
    await ask(api, cover.id, 'r1', 'first');
    await ask(api, cover.id, 'r2');
    await ask(api, cover.id, 'r2', 'second');
    await api.covers.terminalResult({
      id: cover.id,
      resultId: 'g1',
      bank: 'golomtCard',
      response: null,
    });
    await api.covers.terminalResult({
      id: cover.id,
      resultId: 'g1',
      bank: 'golomtCard',
      response: 'g',
    });

    await api.covers.save({ id: cover.id, details: [{ paidType: 'khaanCard', counted: 100 }] });

    const fetched = await api.covers.fetchAmounts({ id: cover.id, endAt: cover.endAt });

    expect(resultsOf(fetched)?.map((one) => one.response)).toEqual(['first', 'second']);
    expect(resultsOf(fetched, 'golomtCard')?.map((one) => one.response)).toEqual(['g']);

    await api.covers.confirm({ id: cover.id });
    await pushAll();

    expect(pushed.covers).toMatchObject([
      {
        details: [
          {
            paidType: 'khaanCard',
            terminalResults: [{ response: 'first' }, { response: 'second' }],
          },
          { paidType: 'golomtCard', terminalResults: [{ id: 'g1', response: 'g' }] },
        ],
      },
    ]);
    await expect(ask(api, cover.id, 'r3')).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('a cash-up the office sent back', () => {
  it('opens again to be corrected and confirmed, and erxes is told', async () => {
    const api = await till();
    const cover = await countNow(api);

    await api.covers.confirm({ id: cover.id });

    // Not at erxes yet, it can't be the one erxes sent back.
    sentBack.ids = [cover.id];
    expect(await api.covers.reopen()).toEqual({ reopened: 0 });
    expect(sentBack.settled).toEqual([]);

    await pushAll();
    expect(await api.covers.reopen()).toEqual({ reopened: 1 });
    expect(sentBack.settled).toEqual([cover.id]);
    expect(await api.covers.detail({ id: cover.id })).toMatchObject({
      status: 'reconf',
      syncState: 'local',
    });

    await api.covers.save({ id: cover.id, description: 'Counted again' });
    await api.covers.confirm({ id: cover.id });
    await pushAll();

    expect(pushed.covers).toMatchObject([
      { id: cover.id, description: null },
      { id: cover.id, description: 'Counted again' },
    ]);
  });

  it('is settled though this hub no longer has it', async () => {
    const api = await till();

    sentBack.ids = ['gone'];
    expect(await api.covers.reopen()).toEqual({ reopened: 0 });
    expect(sentBack.settled).toEqual(['gone']);
  });
});

describe('the cleanup of sent orders', () => {
  it('is an admin’s, and keeps the orders no confirmed cash-up has counted', async () => {
    const { cashier, admin } = await shop();

    await sell(cashier, 'p2', { cashAmount: TEA });

    const cover = await countNow(cashier);

    await cashier.covers.confirm({ id: cover.id });
    await tick();
    await sell(cashier, 'p1', { cashAmount: LATTE });
    await pushAll();

    await expect(cashier.sync.deleteOrders({ before: tomorrow() })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await admin.sync.deleteOrders({ before: tomorrow() })).toEqual({ deleted: 1 });

    // The latte is still to be counted.
    expect(partsOf(await countNow(cashier))).toEqual({ cash: [LATTE, 0] });

    // Sent back, the first keeps what it counted: what is left can't be counted into it again.
    sentBack.ids = [cover.id];
    await cashier.covers.reopen();

    await expect(
      cashier.covers.fetchAmounts({ id: cover.id, endAt: cover.endAt }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await cashier.covers.detail({ id: cover.id })).toMatchObject({
      status: 'reconf',
      details: [{ paidType: 'cash', expected: TEA }],
    });
  });

  it('keeps a returned order until a cash-up has counted its return too', async () => {
    const { cashier, admin } = await shop();
    const order = await sell(cashier, 'p1', { cashAmount: LATTE });
    const sold = await countNow(cashier);

    await cashier.covers.confirm({ id: sold.id });
    await tick();
    await admin.orders.return({ id: order.id, cashAmount: LATTE });
    await pushAll();

    expect(await admin.sync.deleteOrders({ before: tomorrow() })).toEqual({ deleted: 0 });

    const back = await countNow(cashier);

    expect(partsOf(back)).toEqual({ cash: [-LATTE, 0] });

    await cashier.covers.confirm({ id: back.id });
    await pushAll();

    expect(await admin.sync.deleteOrders({ before: tomorrow() })).toEqual({ deleted: 1 });

    // Neither can be counted again without the order.
    sentBack.ids = [sold.id, back.id];
    await cashier.covers.reopen();

    await expect(
      cashier.covers.fetchAmounts({ id: sold.id, endAt: sold.endAt }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      cashier.covers.fetchAmounts({ id: back.id, endAt: back.endAt }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('keeps the orders of a cashier who has made no cash-up at this till yet', async () => {
    const { cashier, admin } = await shop();

    // An admin's own cash-up counts none of the cashier's.
    await sell(admin, 'p1', { cashAmount: LATTE });
    await admin.covers.confirm({ id: (await countNow(admin)).id });
    await sell(cashier, 'p2', { cashAmount: TEA });
    await pushAll();

    expect(await admin.sync.deleteOrders({ before: tomorrow() })).toEqual({ deleted: 1 });
    expect(partsOf(await countNow(cashier))).toEqual({ cash: [TEA, 0] });
  });

  it('keeps the orders of a cash-up erxes hasn’t counted yet, and takes those no cashier took', async () => {
    const { cashier, admin } = await shop();

    await sell(cashier, 'p2', { cashAmount: TEA });
    await cashier.covers.confirm({ id: (await countNow(cashier)).id });

    const { id } = await sell(admin, 'p1', { cashAmount: LATTE });

    // One from before orders had a cashier.
    await db.update(orders).set({ userId: null, syncState: 'synced' }).where(eq(orders.id, id));
    await db.update(orders).set({ syncState: 'synced' });

    expect(await admin.sync.deleteOrders({ before: tomorrow() })).toEqual({ deleted: 1 });
    expect(await cashier.orders.list({})).toMatchObject({ total: 1 });
  });
});

// Last: it stops the stand-in for erxes.
describe('erxes out of reach', () => {
  it('has no sent-back cash-ups to open yet', async () => {
    const api = await till();

    server.closeAllConnections();
    server.close();

    expect(await api.covers.reopen()).toEqual({ reopened: 0 });
  });
});
