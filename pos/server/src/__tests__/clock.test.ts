import { beforeEach, afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { db } from '#/db/client.ts';
import { poses } from '#/db/schema.ts';
import { sell, TEA } from './coverHelpers.ts';
import { startSuite } from './suite.ts';
import { type hub, till } from './till.ts';

// The stand-in for erxes tells the right time; the device's clock is what a test makes it.

startSuite();

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Someone sets the clock, or its battery dies: the time that passed is another matter. */
const setClock = (by: number) => vi.setSystemTime(Date.now() + by);

/** Past the 15 s in which erxes is asked no more, by a clock that is as right as it was. */
const askAgain = () => {
  vi.advanceTimersByTime(16_000);
  setClock(-16_000);
};

const clockOff = async (api: ReturnType<typeof hub>) => (await api.sync.status()).clockOff;

/** Leaves the hub as one started with no internet: no answer from its retail to go by. */
const startOffline = () => db.update(poses).set({ retailUrl: 'http://127.0.0.1:1' });

describe('the device’s clock, by what erxes answers', () => {
  it('is told from 5 minutes off on, ahead or behind, and sells on', async () => {
    const api = await till();

    expect(await clockOff(api)).toBeNull();

    for (const [minutes, told] of [
      [4, null],
      [6, 6],
      [-4, null],
      [-90, -90],
      [1440, 1440],
    ] as const) {
      setClock(minutes * MINUTE);
      askAgain();
      expect(await clockOff(api)).toBe(told);
      await sell(api, 'p2', { cashAmount: TEA });
      setClock(-minutes * MINUTE);
    }
  });

  it('is told, and taken back, though erxes hasn’t answered since the clock was set', async () => {
    const api = await till();

    expect(await clockOff(api)).toBeNull();

    setClock(-DAY);
    expect(await clockOff(api)).toBe(-1440);

    setClock(DAY);
    expect(await clockOff(api)).toBeNull();
  });

  it('is not called wrong for the hours the device slept', async () => {
    const api = await till();

    expect(await clockOff(api)).toBeNull();

    // The clock went on; what counts the time in between stood still.
    setClock(8 * HOUR);
    expect(await clockOff(api)).toBeNull();
  });
});

describe('the device’s clock with no answer from erxes since the hub started', () => {
  it('is behind when the hub has kept a newer time', async () => {
    const api = await till();

    await startOffline();
    expect(await clockOff(api)).toBeNull();

    setClock(-4 * MINUTE);
    expect(await clockOff(api)).toBeNull();

    // After a power cut it starts from another year.
    const kept = Date.now() + 4 * MINUTE;

    vi.setSystemTime(new Date('2015-01-01T08:00:00+08:00'));
    expect(await clockOff(api)).toBe(Math.round((Date.now() - kept) / MINUTE));
  });

  it('goes by the newest order too, and by nothing when it is ahead', async () => {
    const api = await till();

    await startOffline();
    setClock(DAY);
    expect(await clockOff(api)).toBeNull();

    await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });
    setClock(-HOUR);
    expect(await clockOff(api)).toBe(-60);
  });
});
