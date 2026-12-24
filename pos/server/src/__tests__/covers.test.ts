import { describe, expect, it } from 'vite-plus/test';
import { pushed } from './retailApi.ts';
import { countNow, KHAN, LATTE, partsOf, sell, shop, TEA, tick } from './coverHelpers.ts';
import { startSuite } from './suite.ts';
import { pushAll, till } from './till.ts';

startSuite();

describe('a cash-up’s amounts', () => {
  it('counts the cashier’s takings since their last cash-up, from the first sale on', async () => {
    const api = await till();
    const first = await sell(api, 'p2', { cashAmount: TEA });
    const cover = await countNow(api);
    const { paidAt } = await api.orders.detail({ id: first.id });

    expect(cover).toMatchObject({ status: 'new', userId: 'cashier-1', beginAt: paidAt });
    expect(partsOf(cover)).toEqual({ cash: [TEA, 0] });

    await tick();
    await sell(api, 'p1', { cashAmount: LATTE });

    const next = await countNow(api);

    expect(next.beginAt).toEqual(cover.endAt);
    expect(partsOf(next)).toEqual({ cash: [LATTE, 0] });
  });

  it('starts a type other than cash counted at what was sold, on every fetch', async () => {
    const api = await till({ paymentTypes: [KHAN] });

    await sell(api, 'p2', { paidAmounts: [{ type: 'khaanCard', amount: TEA }] });

    const cover = await countNow(api);

    expect(partsOf(cover)).toEqual({ khaanCard: [TEA, TEA] });

    await api.covers.save({ id: cover.id, details: [{ paidType: 'khaanCard', counted: 1 }] });
    await tick();
    await sell(api, 'p1', { paidAmounts: [{ type: 'khaanCard', amount: LATTE }] });

    expect(partsOf(await countNow(api, cover.id))).toEqual({
      khaanCard: [TEA + LATTE, TEA + LATTE],
    });
  });

  it('nets a return by how the money went back, as the old client did', async () => {
    const { cashier, admin } = await shop([KHAN]);

    const byCard = await sell(cashier, 'p1', {
      paidAmounts: [{ type: 'khaanCard', amount: LATTE }],
    });

    await sell(cashier, 'p2', { cashAmount: TEA });
    // The card sale is given back in cash: the card took it, the drawer gave it.
    await admin.orders.return({ id: byCard.id, cashAmount: LATTE });

    expect(partsOf(await countNow(cashier))).toEqual({
      cash: [TEA - LATTE, 0],
      khaanCard: [LATTE, LATTE],
    });
  });

  it('leaves a sale out once it is given back the way it was paid', async () => {
    const { cashier, admin } = await shop();
    const order = await sell(cashier, 'p1', { cashAmount: LATTE });

    await sell(cashier, 'p2', { cashAmount: TEA });
    await admin.orders.return({ id: order.id, cashAmount: LATTE });

    expect(partsOf(await countNow(cashier))).toEqual({ cash: [TEA, 0] });
  });

  it('takes a return off the next cash-up when the sale is counted already', async () => {
    const { cashier, admin } = await shop();
    const order = await sell(cashier, 'p1', { cashAmount: LATTE });

    await cashier.covers.confirm({ id: (await countNow(cashier)).id });
    await tick();
    await sell(cashier, 'p2', { cashAmount: TEA });
    await admin.orders.return({ id: order.id, cashAmount: LATTE });

    expect(partsOf(await countNow(cashier))).toEqual({ cash: [TEA - LATTE, 0] });

    // Off that one only, and off nobody else's.
    expect(partsOf(await countNow(cashier))).toEqual({});
    expect(partsOf(await countNow(admin))).toEqual({});
  });

  it('takes a return off the cash of who gave it back, whoever had sold it', async () => {
    const { cashier, admin } = await shop();
    const order = await sell(cashier, 'p1', { cashAmount: LATTE });
    const back = { id: order.id, cashAmount: LATTE };

    await expect(admin.orders.return({ ...back, givenBy: 'stranger' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    const { returnInfo } = await admin.orders.return({ ...back, givenBy: 'admin-1' });
    const cover = await countNow(admin);

    expect(cover.beginAt).toEqual(new Date(returnInfo?.returnedAt ?? 0));
    expect(partsOf(cover)).toEqual({ cash: [-LATTE, 0] });
    expect(partsOf(await countNow(cashier))).toEqual({ cash: [LATTE, 0] });
  });

  it('expects a return to come from the cash of who sold last', async () => {
    const { cashier, admin } = await shop();

    expect(await admin.orders.likelyGiver()).toEqual({ userId: 'admin-1' });

    await sell(cashier, 'p2', { cashAmount: TEA });

    expect(await admin.orders.likelyGiver()).toEqual({ userId: 'cashier-1' });

    await tick();
    await sell(admin, 'p2', { cashAmount: TEA });

    expect(await admin.orders.likelyGiver()).toEqual({ userId: 'admin-1' });
  });

  it('counts the cash-up’s own cashier when an admin fetches it', async () => {
    const { cashier, admin } = await shop();

    await sell(cashier, 'p2', { cashAmount: TEA });

    const cover = await countNow(cashier);
    const again = await admin.covers.fetchAmounts({ id: cover.id, endAt: cover.endAt });

    expect(again).toMatchObject({ userId: 'cashier-1', updatedBy: 'admin-1' });
    expect(partsOf(again)).toEqual({ cash: [TEA, 0] });
  });

  it('refuses an end still to come, or not after the cash-up before', async () => {
    const api = await till();

    await expect(
      api.covers.fetchAmounts({ endAt: new Date(Date.now() + 10 * 60_000) }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const cover = await countNow(api);

    await expect(api.covers.fetchAmounts({ endAt: cover.endAt })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('keeps the end of a cash-up that has a later one', async () => {
    const api = await till();

    await sell(api, 'p2', { cashAmount: TEA });

    const first = await countNow(api);

    await countNow(api);
    await tick();

    await expect(
      api.covers.fetchAmounts({ id: first.id, endAt: new Date() }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    // Fetched again to the same end, it counts the same orders.
    expect(partsOf(await api.covers.fetchAmounts({ id: first.id, endAt: first.endAt }))).toEqual({
      cash: [TEA, 0],
    });
  });
});

describe('counting a cash-up', () => {
  it('keeps what the cashier counted; the cash is what its notes add up to', async () => {
    const api = await till({ paymentTypes: [{ type: 'voucher', title: 'Voucher' }] });

    await sell(api, 'p2', { cashAmount: TEA });

    const cover = await countNow(api);

    const saved = await api.covers.save({
      id: cover.id,
      description: '  Tea only  ',
      details: [
        {
          paidType: 'cash',
          // A till can't say what was sold, nor a total its notes don't make.
          counted: 1,
          paidSummary: [{ kind: 'cash', kindOfVal: 1000, value: 4, amount: TEA }],
        },
        { paidType: 'voucher', counted: 50_000 },
      ],
    });

    expect(saved).toMatchObject({ description: 'Tea only', updatedBy: 'cashier-1' });
    expect(partsOf(saved)).toEqual({ cash: [TEA, TEA], voucher: [0, 50_000] });
  });

  it('refuses the same payment type twice', async () => {
    const api = await till();
    const cover = await countNow(api);

    await expect(
      api.covers.save({
        id: cover.id,
        details: [
          { paidType: 'cash', counted: 1 },
          { paidType: 'cash', counted: 2 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('pushes a confirmed cash-up as it is kept, and lets nothing change it after', async () => {
    const api = await till();

    await sell(api, 'p2', { cashAmount: TEA });

    const cover = await countNow(api);

    await api.covers.confirm({ id: cover.id });
    await pushAll();

    expect(pushed.covers).toMatchObject([
      {
        id: cover.id,
        status: 'confirm',
        userId: 'cashier-1',
        details: [{ paidType: 'cash', expected: TEA, counted: 0 }],
      },
    ]);
    expect(await api.covers.detail({ id: cover.id })).toMatchObject({ syncState: 'synced' });

    await expect(api.covers.save({ id: cover.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(api.covers.remove({ id: cover.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      api.covers.fetchAmounts({ id: cover.id, endAt: cover.endAt }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('lists the cash-ups that ended in the range, a cashier’s own only', async () => {
    const { cashier, admin } = await shop();
    const mine = await countNow(cashier);
    const theirs = await countNow(admin);
    const range = { from: new Date(Date.now() - 3_600_000), to: new Date() };

    expect((await cashier.covers.list(range)).map((one) => one.id)).toEqual([mine.id]);
    expect((await admin.covers.list(range)).map((one) => one.id)).toEqual([theirs.id, mine.id]);
    expect(await cashier.covers.list({ to: new Date(Date.now() - 3_600_000) })).toEqual([]);
    await expect(cashier.covers.detail({ id: theirs.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
