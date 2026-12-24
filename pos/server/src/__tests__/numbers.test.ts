import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { startSuite } from './suite.ts';
import { till } from './till.ts';

startSuite();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24, 10) });
});

afterEach(() => {
  vi.useRealTimers();
});

/** The POS's settings, on its till with that number. */
const tillNumbered = (number: number, pos: Record<string, unknown> = {}) =>
  till(pos, { device: { id: `device-${number}`, number } });

const save = async (api: Awaited<ReturnType<typeof till>>) =>
  (await api.orders.save({ items: [{ productId: 'p1', quantity: 1 }] })).number;

describe('order numbers', () => {
  it('say which till it is from the second one on, before the count', async () => {
    const second = await tillNumbered(2);

    expect(await save(second)).toBe('20261224_2.0001');
    expect(await save(second)).toBe('20261224_2.0002');
  });

  it('say it after the POS’s begin number', async () => {
    expect(await save(await tillNumbered(1, { beginNumber: 'A' }))).toBe('20261224_A.0001');
    expect(await save(await tillNumbered(2, { beginNumber: 'A' }))).toBe('20261224_A.2.0001');
  });

  it('go on from the ones that start the same, whatever others the day has', async () => {
    const first = await tillNumbered(1);

    expect(await save(first)).toBe('20261224_0001');

    // The settings change during the day, and back: no number is given twice.
    await save(await tillNumbered(2));
    await save(await tillNumbered(1, { beginNumber: 'A' }));
    await save(await tillNumbered(1, { beginNumber: 'A' }));

    expect(await save(await tillNumbered(1))).toBe('20261224_0002');
    expect(await save(await tillNumbered(2))).toBe('20261224_2.0002');
    expect(await save(await tillNumbered(1, { beginNumber: 'A' }))).toBe('20261224_A.0003');
  });

  it('start again each day, and skip no further than the POS lets them', async () => {
    const api = await tillNumbered(1, { maxSkipNumber: 5 });
    const count = async () => Number((await save(api)).slice('20261224_'.length));
    const first = await count();
    const next = await count();

    expect(first).toBeGreaterThanOrEqual(1);
    expect(first).toBeLessThanOrEqual(5);
    expect(next).toBeGreaterThan(first);
    expect(next).toBeLessThanOrEqual(first + 5);

    vi.setSystemTime(new Date(2026, 11, 25, 9));

    expect(await save(await tillNumbered(1))).toBe('20261225_0001');
  });
});
