import type { Server } from 'node:http';
import type { TillApp } from '@retail/pos-ui/till-app';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { CODE, RETAIL_URL, startRetailApi } from '../../server/src/__tests__/retailApi.ts';
import { PASSWORD } from '../../server/src/__tests__/retailConfig.ts';
import {
  type Computer,
  createComputer,
  type ElectronApplication,
  hubOf,
  isRunning,
  type Locator,
  type Page,
  processesOf,
  quit,
} from './packagedApp.ts';

// The packaged app on the real hub and till, as a shop meets it: installed, set up by a link, sold
// on, closed and opened again. Each test goes on from the one before it.

declare global {
  interface Window {
    erxesPos: TillApp;
  }
}

const linkTo = (url: string) => `erxes-pos://connect?url=${encodeURIComponent(url)}&code=${CODE}`;

/** Waits for a part of the page; false when it doesn't come. */
const shows = (part: Locator, timeout = 30_000) =>
  part.waitFor({ timeout }).then(
    () => true,
    () => false,
  );

const goods = (page: Page) => page.getByRole('button', { name: 'Latte — Сагсанд нэмэх' });

const inCart = (page: Page) =>
  page.getByRole('complementary', { name: 'Захиалгын сагс' }).getByText('Latte');

/** Whether the hub answers the page. */
const answers = (page: Page) =>
  page.evaluate(async () => (await fetch('/health')).ok).catch(() => false);

const isOpen = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible());

const sizeOf = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentSize());

/** A Mac gives a full screen a desktop of its own: a test leaves that of whoever sits there alone. */
const FULL_SCREEN = process.platform === 'darwin' ? [false] : [false, true];

describe('the packaged app', () => {
  let retail: Server;
  let computer: Computer;
  let app: ElectronApplication;
  let page: Page;
  let size: Awaited<ReturnType<typeof sizeOf>>;

  beforeAll(async () => {
    retail = startRetailApi();
    computer = await createComputer();
  });

  afterAll(async () => {
    if (isRunning(app.process().pid ?? 0)) await quit(app);

    computer.throwAway();
    retail.close();
  });

  it('opens on the first start where a till is connected', async () => {
    ({ app, page } = await computer.start());

    expect(await shows(page.getByLabel('Холбоос эсвэл код'))).toBe(true);
    expect(await page.evaluate(() => outerWidth >= screen.availWidth)).toBe(true);
    await quit(app);
  });

  it('takes the setup link it is opened with', async () => {
    ({ app, page } = await computer.start(linkTo('https://first.example')));

    expect(await shows(page.getByText('first.example'))).toBe(true);
  });

  it('takes the link of another start, which ends', async () => {
    expect(await computer.startAgain(linkTo(RETAIL_URL))).toBe(0);
    expect(await shows(page.getByText(RETAIL_URL))).toBe(true);
  });

  it('connects with it, and a cashier signs in and sells', async () => {
    await page.getByRole('button', { name: 'Холбох' }).click();
    await page.locator('input[type=email], input[name=email]').fill('cashier@shop.test');
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.keyboard.press('Enter');
    await goods(page).click();

    expect(await shows(inCart(page))).toBe(true);
  });

  it('starts its hub again when that dies, the cart as it was', async () => {
    const killed = await hubOf(app);

    expect(killed).toBeGreaterThan(0);
    process.kill(killed ?? 0, 'SIGKILL');
    await expect.poll(() => answers(page)).toBe(false);

    await expect.poll(() => answers(page), { timeout: 30_000 }).toBe(true);
    expect(await hubOf(app)).not.toBe(killed);
    expect(await inCart(page).isVisible()).toBe(true);
  });

  it('lets the store’s other devices in while it is told to, the cart as it was', async () => {
    const change = (on: boolean) => page.evaluate((to) => window.erxesPos.sharing?.change(to), on);
    const { addresses = [] } = (await change(true)) ?? {};

    const reached = () =>
      Promise.all(
        addresses.map((address) =>
          fetch(`${address}/health`).then(
            ({ ok }) => ok,
            () => false,
          ),
        ),
      );

    expect(await reached()).toEqual(addresses.map(() => true));

    expect(await change(false)).toEqual({ on: false, addresses: [] });
    expect(await reached()).toEqual(addresses.map(() => false));
    expect(await inCart(page).isVisible()).toBe(true);
  });

  it.each(FULL_SCREEN)(
    'goes on beside the clock when it is closed, and opens again as it was: full screen %s',
    async (isFull) => {
      await app.evaluate(
        ({ BrowserWindow }, full) => BrowserWindow.getAllWindows()[0]?.setFullScreen(full),
        isFull,
      );
      size = await sizeOf(app);

      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
      await expect.poll(() => isOpen(app)).toBe(false);
      expect(await answers(page)).toBe(true);

      await computer.startAgain();
      await expect.poll(() => isOpen(app)).toBe(true);
      expect(await sizeOf(app)).toEqual(size);
    },
  );

  it('leaves no process behind when it quits', async () => {
    const processes = await processesOf(app);

    expect(processes.length).toBeGreaterThan(2);
    await quit(app);

    await expect.poll(() => processes.filter(({ pid }) => isRunning(pid))).toEqual([]);
    expect(computer.hasUnfinishedDatabase()).toBe(false);
  });

  it('has the POS, the cashier, the cart and its window as they were after a restart', async () => {
    ({ app, page } = await computer.start());

    expect(await shows(inCart(page))).toBe(true);
    expect(await sizeOf(app)).toEqual(size);
  });
});
