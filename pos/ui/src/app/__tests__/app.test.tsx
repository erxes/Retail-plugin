import { ORPCError } from '@orpc/client';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { noAnswer, standInHub } from '@/test/hub';
import { configOf, orderOf, posOf } from '@/test/standIns';
import { button, ELSEWHERE, later, openTill, press, scan, typeInto, words } from '@/test/till';

afterEach(() => {
  window.dispatchEvent(new Event('online'));
});

describe('a till with its cashier signed in', () => {
  it('sells: a product goes in the cart and is saved in the cashier’s session', async () => {
    const sent = standInHub({ 'orders/save': () => orderOf('o1', '20261201_0007') });

    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Цэвэр ус — Сагсанд нэмэх');

    expect(words()).toContain('Төлбөр төлөх2,400₮');

    await press('Хадгалах');

    expect(sent.find(({ path }) => path === 'orders/save')).toMatchObject({
      session: 'Bearer session-1',
      input: { items: [{ productId: 'p1', quantity: 2 }] },
    });
  });

  it('goes on when the device loses its network: what sells is on the device itself', async () => {
    const sent = standInHub({ 'orders/save': () => orderOf('o1', '20261201_0007') });

    await openTill();
    window.dispatchEvent(new Event('offline'));
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');
    await press('Захиалгын түүх');

    const paths = sent.map(({ path }) => path);

    expect(paths).toContain('orders/save');
    expect(paths.lastIndexOf('orders/list')).toBeGreaterThan(paths.indexOf('orders/save'));
    expect(words()).toContain('захиалга олдлоо');
  });
});

/** What the till sent to save, one after another. */
const saves = (sent: ReturnType<typeof standInHub>) =>
  z
    .array(z.object({ input: z.looseObject({ newId: z.string().optional() }) }))
    .parse(sent.filter(({ path }) => path === 'orders/save'))
    .map(({ input }) => input.newId);

/** A hub that takes the order, but whose answer is lost the first time. */
const losesFirst = () => {
  let lost = false;

  return () => {
    if (lost) return orderOf('o1', '20261201_0007');

    lost = true;

    return noAnswer();
  };
};

describe('a new order whose answer is lost', () => {
  it('goes again under the same id, and the next order under another', async () => {
    const sent = standInHub({ 'orders/save': losesFirst() });

    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');

    expect(words()).toContain('Төлбөр төлөх1,200₮');

    await press('Хадгалах');

    expect(words()).toContain('Сагс хоосон');

    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');

    const [first, again, next] = saves(sent);

    expect(first).toMatch(/^[\da-f-]{36}$/u);
    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });

  it('keeps its id when the page is loaded again meanwhile, and loses it with the cart', async () => {
    const sent = standInHub({ 'orders/save': () => noAnswer() });

    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');
    await openTill();
    await press('Хадгалах');
    await press('Шинэ захиалга');
    await press('Эхлэх');
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');

    const [first, again, next] = saves(sent);

    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });
});

const unpaid = () => ({ ...orderOf('o1', '20261201_0007'), cashAmount: 0, paidAt: null });

describe('an order another device deleted', () => {
  it('is saved as a new one, not as the one whose answer was lost before', async () => {
    let calls = 0;

    const sent = standInHub({
      'orders/list': () => ({ orders: [unpaid()], total: 1 }),
      'orders/detail': unpaid,
      'orders/save': () => {
        calls += 1;

        if (calls === 1) return noAnswer();

        if (calls === 2) throw new ORPCError('NOT_FOUND', { message: 'Захиалга алга' });

        return orderOf('o3', '20261201_0008');
      },
    });

    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');
    await press('0007');
    await press('Нээх');
    await press('Хадгалах');

    const [lost, deleted, saved] = saves(sent);

    expect(lost).toBeDefined();
    expect(deleted).toBeUndefined();
    expect(saved).toBeDefined();
    expect(saved).not.toBe(lost);
  });
});

describe('a scan', () => {
  it.each([
    ['in English', '4865000000011', false],
    ['in Mongolian', '4865000000011', true],
    ['in Mongolian, letters too', 'AB4865', true],
  ])('puts the product in the cart with the keyboard %s', async (_how, barcode, mongolian) => {
    const config = configOf('pos-1', 'Салбар дэлгүүр');

    standInHub({
      'configs/current': () => ({
        ...config,
        products: config.products.map((product) => ({ ...product, barcodes: [barcode] })),
      }),
    });
    await openTill();
    await scan(barcode, { mongolian });

    expect(words()).toContain('Төлбөр төлөх1,200₮');
  });

  it('is whole however late a busy page comes to its keys', async () => {
    standInHub();
    await openTill();
    await scan('4865000000011', { busy: 60 });

    expect(words()).toContain('Төлбөр төлөх1,200₮');
  });

  it('does so from the search too, and clears it', async () => {
    standInHub();
    await openTill();

    const search = document.querySelector<HTMLInputElement>('input[type="search"]');

    search?.focus();
    await typeInto(search, '₮,.:??');
    await scan('4865000000011', { mongolian: true });

    expect(words()).toContain('Төлбөр төлөх1,200₮');
    expect(search?.value).toBe('');
  });
});

describe('a till that doesn’t answer', () => {
  it.each([
    ['the till itself', undefined, 'Касс хариу өгсөнгүй. Дахин оролдоод'],
    ['another device', ELSEWHERE, 'Кассын компьютер хариу өгсөнгүй. Сүлжээгээ шалгаад'],
  ])('says so in words for the cashier on %s', async (_where, at, says) => {
    standInHub({ 'orders/save': () => noAnswer() });
    await openTill({ at });
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Хадгалах');

    expect(words()).toContain(says);
    expect(words()).not.toContain('Failed to fetch');
    expect(button('Хадгалах')).toBeDefined();
  });

  it('is off with no word of the browser’s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    standInHub({ 'configs/list': () => noAnswer() });
    await openTill({ at: ELSEWHERE });
    await later(10_000);

    expect(words()).toContain('Касс хариу өгөхгүй байна');
    expect(words()).not.toContain('Failed to fetch');
  });

  it('says so with why, and opens once it does', async () => {
    let gone = true;

    vi.useFakeTimers({ shouldAdvanceTime: true });
    standInHub({
      'configs/list': () => {
        if (gone) throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Disk is full' });

        return [posOf('pos-1', 'Салбар дэлгүүр')];
      },
    });
    await openTill();
    await later(10_000);

    expect(words()).toContain('Касс хариу өгөхгүй байна');
    expect(words()).toContain('Disk is full');

    gone = false;
    await press('Дахин оролдох');

    expect(words()).toContain('Сагс хоосон');
  });
});
