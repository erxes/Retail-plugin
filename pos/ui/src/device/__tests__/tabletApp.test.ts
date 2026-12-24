import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { type Native, standInTablet } from '@/test/tabletBridge';
import type { Tablet, TillApp } from '../tillApp';

const LINK = 'erxes-pos://connect?url=https%3A%2F%2Fshop.example.mn&code=K7QF3MWX9P';
const OTHER = 'erxes-pos://connect?url=https%3A%2F%2Fshop.example.mn&code=ABCDE23456';

const HOUR = 60 * 60_000;

const latest = (version: string) => ({
  status: 200,
  headers: {},
  data: `version: ${version}\nfiles:\n  - url: erxes-POS-Setup.exe\n`,
});

/** A tablet's app as `version`, with `native` in place of what a test is about. */
const start = async (
  native: Native = {},
  {
    version = '1.9.3',
    started,
    platform = 'android',
  }: { version?: string; started?: string; platform?: Tablet } = {},
) => {
  const app = standInTablet(
    {
      'Till.info': () => ({ model: 'Tablet', version }),
      'App.getLaunchUrl': () => (started ? { url: started } : undefined),
      'CapacitorHttp.get': () => latest('0.0.1'),
      ...native,
    },
    { startedWith: started, platform },
  );

  const { findTillApp } = await import('../findTillApp');
  const till = await findTillApp();

  if (!till) throw new Error('No app was found');

  return { ...app, till };
};

/** What the till hears of the links from now on. */
const linksOf = (till: TillApp) => {
  const heard: string[] = [];
  const stop = till.onSetupLink((link) => heard.push(link));

  return { heard, stop };
};

const updatesOf = (till: TillApp) => {
  const heard: string[] = [];

  till.updates?.onReady((version) => heard.push(version));

  return heard;
};

/** Lets what was asked of the app come back. */
const settle = () => vi.advanceTimersByTimeAsync(10);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** What an app of version `current` hears when the release has `version`. */
const heardOf = async (version: string, current: string) => {
  const { till } = await start(
    { 'CapacitorHttp.get': () => latest(version) },
    { version: current },
  );

  const heard = updatesOf(till);

  await settle();

  return heard;
};

describe('the app the till runs in', () => {
  it('is Android’s where Capacitor says the page is native', async () => {
    const { till } = await start({}, { version: '1.9.3' });

    expect(till).toMatchObject({ platform: 'android', version: '1.9.3' });
    expect(till.sharing).toBeUndefined();
  });

  it('is an iPad’s, which gets its updates from the App Store', async () => {
    const asked = vi.fn<() => unknown>(() => latest('9.9.9'));
    const { till } = await start({ 'CapacitorHttp.get': asked }, { platform: 'ios' });

    await settle();

    expect(till).toMatchObject({ platform: 'ios', version: '1.9.3' });
    expect(till.updates).toBeUndefined();
    expect(asked).not.toHaveBeenCalled();
  });

  it('is the one the Windows app gives the page', async () => {
    const windows = { platform: 'windows', version: '1.0.0' };

    vi.stubGlobal('erxesPos', windows);

    const { findTillApp } = await import('../findTillApp');

    await expect(findTillApp()).resolves.toBe(windows);
  });

  it('is none in a browser', async () => {
    const { findTillApp } = await import('../findTillApp');

    await expect(findTillApp()).resolves.toBeNull();
  });
});

describe('the links a tablet opens the app with', () => {
  it.each(['android', 'ios'] as const)(
    'tells the one it was started with once on %s, which gives it twice',
    async (platform) => {
      const { till } = await start({}, { started: LINK, platform });
      const { heard } = linksOf(till);

      await settle();

      expect(heard).toEqual([LINK]);
    },
  );

  it('tells the one it was started with when only asking for it gives it', async () => {
    const { till } = await start({ 'App.getLaunchUrl': () => ({ url: LINK }) });
    const { heard } = linksOf(till);

    await settle();

    expect(heard).toEqual([LINK]);
  });

  it('tells no old link when the page was only loaded again', async () => {
    const [entry] = [Object.assign(new PerformanceMark('page'), { type: 'reload' })];

    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([entry]);

    const { till } = await start({ 'App.getLaunchUrl': () => ({ url: LINK }) });
    const { heard } = linksOf(till);

    await settle();

    expect(heard).toEqual([]);
  });

  it('tells one that came before anyone listened, and each one after, the same one again too', async () => {
    const { till, open } = await start();

    await settle();
    open(LINK);

    const { heard } = linksOf(till);

    open(OTHER);
    open(OTHER);

    expect(heard).toEqual([LINK, OTHER, OTHER]);
  });

  it('tells nothing to who no longer listens', async () => {
    const { till, open } = await start();

    await settle();

    const { heard, stop } = linksOf(till);

    stop();
    open(LINK);

    expect(heard).toEqual([]);
  });
});

describe('an update on Android', () => {
  it.each([
    ['1.10.0', '1.9.3'],
    ['2.0.0', '1.99.99'],
    ['1.9.4', '1.9.3'],
  ])('%s is told to %s', async (version, current) => {
    await expect(heardOf(version, current)).resolves.toEqual([version]);
  });

  it.each([
    ['1.9.3', '1.9.3'],
    ['1.9.3', '1.10.0'],
    ['0.99.0', '1.0.0'],
  ])('%s is no news to %s', async (version, current) => {
    await expect(heardOf(version, current)).resolves.toEqual([]);
  });

  it('is asked for in the release at the start and once a day', async () => {
    const asked: unknown[] = [];

    await start({
      'CapacitorHttp.get': ({ url }) => {
        asked.push(url);

        return latest('1.9.3');
      },
    });
    await settle();
    await vi.advanceTimersByTimeAsync(23 * HOUR);

    expect(asked).toEqual([
      'https://github.com/erxes/Retail-plugin/releases/download/pos/latest.yml',
    ]);

    await vi.advanceTimersByTimeAsync(HOUR);

    expect(asked).toHaveLength(2);
  });

  it.each([
    [
      'without internet',
      () => {
        throw new Error('Unable to resolve host');
      },
    ],
    ['with GitHub out of order', () => ({ ...latest('1.10.0'), status: 503 })],
  ])('is asked for again within the hour when the shop opened %s', async (_, first) => {
    let answer: () => unknown = first;

    const { till } = await start({ 'CapacitorHttp.get': () => answer() });
    const heard = updatesOf(till);

    await settle();

    expect(heard).toEqual([]);

    answer = () => latest('1.10.0');
    await vi.advanceTimersByTimeAsync(HOUR);

    expect(heard).toEqual(['1.10.0']);
  });

  it('is installed by the browser, which gets the file', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { till } = await start();

    await till.updates?.install();

    expect(open.mock.calls).toEqual([
      ['https://github.com/erxes/Retail-plugin/releases/download/pos/erxes-POS.apk'],
    ]);
  });
});

describe('printing on a tablet', () => {
  it('passes the job on and answers with what went wrong', async () => {
    const jobs: unknown[] = [];

    const { till } = await start({
      'Till.print': (job) => {
        jobs.push(job);

        return { problem: 'unreachable' };
      },
    });

    await expect(till.print({ printer: 'tcp:192.168.1.50:9100', paper: 58 })).resolves.toBe(
      'unreachable',
    );
    expect(jobs).toEqual([{ printer: 'tcp:192.168.1.50:9100', paper: 58 }]);
  });

  it('answers with nothing when it is printed', async () => {
    const { till } = await start({ 'Till.print': () => ({ problem: null }) });

    await expect(till.print({ printer: null, paper: 80 })).resolves.toBeNull();
  });

  it('lists the printers the tablet knows', async () => {
    const printers = [{ id: 'bt:00:11:22:33:44:55', name: 'Printer' }];
    const { till } = await start({ 'Till.printers': () => ({ printers }) });

    await expect(till.printers()).resolves.toEqual(printers);
  });
});
