import { describe, expect, it, vi } from 'vite-plus/test';
import { countNow, sell, TEA } from './coverHelpers.ts';
import { answer, devices, pushed } from './retailApi.ts';
import { config } from './retailConfig.ts';
import { startSuite } from './suite.ts';
import { connect, signIn, till } from './till.ts';

startSuite();

describe('a device set up at another place', () => {
  it('says what still waits of the POS it was at before, which goes once it is back there', async () => {
    const before = await till();

    // A manager disconnected it, and it sold on.
    devices.tokens.clear();
    await sell(before, 'p2', { cashAmount: TEA });
    await sell(before, 'p2', { cashAmount: TEA });
    await before.covers.confirm({ id: (await countNow(before)).id });
    // An order no one paid is no sale.
    await before.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    const other = config('Second hall');

    devices.posId = 'pos-2';
    devices.usedBy = null;
    answer.body = { ...other, pos: { ...other.pos, id: 'pos-2' } };
    await connect('pos-2');

    const after = await signIn(undefined, 'pos-2');

    await sell(after, 'p2', { cashAmount: TEA });
    expect(await after.sync.status()).toMatchObject({
      pending: 1,
      elsewhere: [{ id: 'pos-1', name: 'Main till', waiting: 3 }],
    });
    expect(await before.sync.status()).toMatchObject({
      pending: 2,
      coversWaiting: 1,
      elsewhere: [{ id: 'pos-2', name: 'Second hall', waiting: 1 }],
    });

    devices.posId = 'pos-1';
    devices.usedBy = null;
    answer.body = config();
    await connect('pos-1');

    // What waited goes by itself once it is connected.
    await vi.waitFor(async () =>
      expect(await after.sync.status()).toMatchObject({ elsewhere: [] }),
    );
    expect(pushed.orders).toHaveLength(2);
    expect(pushed.covers).toHaveLength(1);
  });
});
