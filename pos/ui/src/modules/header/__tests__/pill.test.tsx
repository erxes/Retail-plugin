import { ORPCError } from '@orpc/client';
import { describe, expect, it, vi } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { statusOf } from '@/test/standIns';
import { button, ELSEWHERE, later, openTill, press, words } from '@/test/till';

type Status = ReturnType<typeof statusOf>;

const OTHER: Status['elsewhere'] = [{ id: 'pos-2', name: 'Захын дэлгүүр', waiting: 4 }];

const REFUSED: Status['refused'] = [
  { id: 'o1', number: '20261201_0001', error: 'Out of stock' },
  { id: 'o2', number: '20261201_0002', error: 'Out of stock' },
];

describe('what the header says of the till’s sales', () => {
  it.each<[string, Partial<Status>, string]>([
    ['every sale is sent', {}, 'Бүгд илгээгдсэн'],
    ['some wait', { pending: 3 }, '3 захиалга илгээгдээгүй'],
    ['erxes refused some', { refused: REFUSED, pending: 3 }, 'erxes 2 захиалгаас татгалзсан'],
    ['there is no internet', { connection: 'offline' }, 'Интернэтгүй · борлуулалт үргэлжилнэ'],
    [
      'there is no internet and some wait',
      { connection: 'offline', pending: 3 },
      'Интернэтгүй · 3 захиалга хүлээгдэж байна',
    ],
    ['the clock is ahead', { clockOff: 12 }, 'Төхөөрөмжийн цаг 12 минут түрүүлсэн байна'],
    ['the clock is behind', { clockOff: -180 }, 'Төхөөрөмжийн цаг 3 цаг хоцорсон байна'],
    [
      'another POS of the device has sales waiting',
      { elsewhere: OTHER },
      '«Захын дэлгүүр» кассын борлуулалт илгээгдээгүй',
    ],
    [
      'the clock is wrong and more is, the worst first',
      { clockOff: 12, refused: REFUSED, elsewhere: OTHER, pending: 3 },
      'Төхөөрөмжийн цаг 12 минут түрүүлсэн байна',
    ],
    [
      'erxes refused some and there is no internet',
      { refused: REFUSED, connection: 'offline', pending: 3 },
      'erxes 2 захиалгаас татгалзсан',
    ],
    [
      'only the internet keeps another POS waiting too',
      { elsewhere: OTHER, connection: 'offline' },
      'Интернэтгүй · борлуулалт үргэлжилнэ',
    ],
  ])('when %s, and leads to what to do', async (_, status, says) => {
    standInHub({ 'sync/status': () => statusOf(status) });
    await openTill();

    expect(button(says).getAttribute('href')).toBe('/settings?section=sync');
  });

  it('asks to connect again once erxes let the till go, with the cart kept', async () => {
    standInHub({ 'sync/status': () => statusOf({ connection: 'disconnected', pending: 3 }) });
    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Кассаа дахин холбоно уу');

    expect(words()).toContain('Хийсэн борлуулалт энэ төхөөрөмж дээр хадгалагдсан хэвээр');
    expect(words()).toContain('энэ кассын (1-р касс) «Дахин холбох» товчийг');
    expect(words()).toContain('Холбоос эсвэл код');
    expect(words()).toContain('Төлбөр төлөх1,200₮');
  });

  it('says the till doesn’t answer once it has not for a while', async () => {
    let gone = false;

    vi.useFakeTimers({ shouldAdvanceTime: true });
    standInHub({
      'sync/status': () => {
        if (gone) throw new ORPCError('INTERNAL_SERVER_ERROR');

        return statusOf();
      },
    });
    await openTill();
    gone = true;
    await later(30_000);

    expect(button('Касс хариу өгөхгүй байна')).toBeDefined();
  });
});

const openSettings = async (status: Partial<Status>, at?: string) => {
  standInHub({ 'sync/status': () => statusOf(status) });
  await openTill({ path: '/settings?section=sync', at });
};

describe('what the settings say of it, and what to do', () => {
  it('has the time a wrong clock shows, and what comes of it', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T14:35:00'), shouldAdvanceTime: true });
    await openSettings({ clockOff: 12 });

    expect(words()).toContain('Төхөөрөмжийн цаг 12 минут түрүүлсэн байна');
    expect(words()).toContain('Одоо 2026.12.24 14:35 гэж харуулж байна');
    expect(words()).toContain('өдрийн борлуулалт, хаалт буруу гарна');
  });

  it('names the other POS, how much of it waits, and connects it again', async () => {
    await openSettings({ elsewhere: OTHER });

    expect(words()).toContain('«Захын дэлгүүр» касс: 4 борлуулалт, хаалт илгээгдээгүй');
    expect(words()).toContain('Тэр дэлгүүрийн картын «Касс» хэсгээс шинэ холбоос, код авч');

    await press('Дахин холбох');

    expect(words()).toContain('Холбоос эсвэл код');
  });

  it('leaves connecting to the till itself on another device', async () => {
    await openSettings({ connection: 'disconnected', elsewhere: OTHER }, ELSEWHERE);

    expect(words()).toContain('апп суусан кассын төхөөрөмж дээр хийнэ');
    expect(() => button('Дахин холбох')).toThrow('No «Дахин холбох»');
  });
});
