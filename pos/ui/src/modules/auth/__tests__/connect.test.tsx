import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { standInHub } from '@/test/hub';
import { configOf, posOf } from '@/test/standIns';
import { appOf, button, field, openTill, press, scan, type, words } from '@/test/till';

const LINK = 'erxes-pos://connect?url=https%3A%2F%2Fshop.example.mn&code=K7QF3MWX9P';

const REFUSED = 'Код буруу эсвэл хугацаа нь дууссан байна';

/** An app that was opened with a link. */
const openedWith = (link: string) =>
  appOf({
    onSetupLink: (listener) => {
      listener(link);

      return () => undefined;
    },
  });

/** A hub with no POS until `connect` is answered. */
const bareHub = (connect: () => unknown = () => ({ id: 'pos-1', name: 'Салбар дэлгүүр' })) => {
  let connected = false;

  return standInHub({
    'configs/list': () => (connected ? [posOf('pos-1', 'Салбар дэлгүүр')] : []),
    'configs/connect': () => {
      const pos = connect();

      connected = true;

      return pos;
    },
  });
};

const connectCalls = (sent: ReturnType<typeof standInHub>) =>
  sent.filter(({ path }) => path === 'configs/connect').map(({ input }) => input);

describe('a device that is no till yet', () => {
  it('leads back to the page of the app first, then to what a manager gives', async () => {
    bareHub();
    await openTill({ signedIn: false });

    const page = words();

    expect(page).toContain('Кассаа холбох');
    expect(page).toContain('«Аппыг нээж холбох» товчийг дарна уу');
    expect(page.indexOf('«Төхөөрөмж нэмэх»')).toBeGreaterThan(page.indexOf('«Аппыг нээж холбох»'));
    expect(() => field('Хаяг')).toThrow('No field');
  });

  it('connects with a pasted link, then asks who sells', async () => {
    const sent = bareHub();

    await openTill({ signedIn: false });
    await type('Холбоос эсвэл код', 'https://shop.example.mn/pos#K7QF3MWX9P');
    await press('Холбох');

    expect(connectCalls(sent)).toEqual([{ url: 'https://shop.example.mn', code: 'K7QF3MWX9P' }]);
    expect(words()).toContain('Тавтай морил');
  });

  it('asks the address only beside a bare code, and sends both', async () => {
    const sent = bareHub();

    await openTill({ signedIn: false });
    await type('Холбоос эсвэл код', 'k7qf3-mwx9p');
    await press('Холбох');

    expect(words()).toContain('Хаягаа бүтнээр нь оруулна уу, жишээ нь retail.example.mn');
    expect(words()).toContain('erxes дээр кодын яг доор байгаа');
    expect(connectCalls(sent)).toEqual([]);

    await type('Хаяг', 'shop.example.mn');
    await press('Холбох');

    expect(connectCalls(sent)).toEqual([{ url: 'https://shop.example.mn', code: 'K7QF3MWX9P' }]);
  });

  it.each([
    ['one short', 'K7QF3-MWX9', '10 тэмдэгттэй кодоо оруулна уу'],
    ['typed on a keyboard in Mongolian', 'о7фө3-мцч9з', 'Гарын хэлийг англи болгоод'],
    ['with a letter no code has', 'K7QF3-MWX9O', 'Код дотор 0, O, 1, I, L байдаггүй'],
  ])('sends nothing for a code %s, and says what to do', async (_what, typed, toDo) => {
    const sent = bareHub();

    await openTill({ signedIn: false });
    await type('Холбоос эсвэл код', typed);
    await press('Холбох');

    expect(words()).toContain(toDo);
    expect(connectCalls(sent)).toEqual([]);
  });

  it.each([
    ['nothing answers', 'SERVICE_UNAVAILABLE'],
    ['something else answers', 'BAD_GATEWAY'],
  ])('points to a typed address first when %s there', async (_what, code) => {
    bareHub(() => {
      throw new ORPCError(code, { message: 'Интернэтээ шалгана уу' });
    });
    await openTill({ signedIn: false });
    await type('Холбоос эсвэл код', 'K7QF3-MWX9P');
    await type('Хаяг', 'shop.exmaple.mn');
    await press('Холбох');

    const page = words();
    const about = page.indexOf('«shop.exmaple.mn» гэсэн хаягаа эхлээд шалгана уу');

    expect(about).toBeGreaterThan(-1);
    expect(page.indexOf('Интернэтээ шалгана уу')).toBeGreaterThan(about);
  });

  it('shows where a link it was opened with leads, and waits for the button', async () => {
    const sent = bareHub();

    await openTill({ signedIn: false, app: openedWith(LINK) });

    expect(words()).toContain('shop.example.mn');
    expect(words()).toContain('K7QF3-MWX9P');
    expect(connectCalls(sent)).toEqual([]);

    await press('Холбох');

    expect(connectCalls(sent)).toEqual([{ url: 'https://shop.example.mn', code: 'K7QF3MWX9P' }]);
    expect(words()).toContain('Тавтай морил');
  });

  it('says why it was refused in the words it was given, and takes another link', async () => {
    const sent = bareHub(() => {
      throw new ORPCError('BAD_REQUEST', { message: REFUSED });
    });

    await openTill({ signedIn: false, app: openedWith(LINK) });
    await press('Холбох');

    expect(words()).toContain(REFUSED);

    await press('Өөр холбоос, код оруулах');

    expect(words()).not.toContain(REFUSED);

    await type('Холбоос эсвэл код', 'https://shop.example.mn/pos#ABCDE23456');
    await press('Холбох');

    expect(connectCalls(sent)).toEqual([
      { url: 'https://shop.example.mn', code: 'K7QF3MWX9P' },
      { url: 'https://shop.example.mn', code: 'ABCDE23456' },
    ]);
  });

  it('says a link it can’t read is incomplete', async () => {
    bareHub();
    await openTill({ signedIn: false, app: openedWith('erxes-pos://connect?code=K7QF3MWX9P') });

    expect(words()).toContain('Холбоос дутуу байна');
    expect(field('Холбоос эсвэл код').value).toBe('');
  });
});

/** A cashier with one product in the cart, whose app is then opened with a link. */
const openedWhileSelling = async () => {
  await openTill();
  await press('Цэвэр ус — Сагсанд нэмэх');
  await openTill({ app: openedWith(LINK) });
};

const WITH_CART = 'Төлбөр төлөх1,200₮';

describe('a link that comes while a cashier sells', () => {
  it('adds its POS and leaves the cashier at theirs, with the cart', async () => {
    const poses = [posOf('pos-1', 'Салбар дэлгүүр')];

    standInHub({
      'configs/list': () => poses,
      'configs/current': (input) => {
        const { posId } = z.object({ posId: z.string() }).parse(input);

        return configOf(posId, poses.find(({ id }) => id === posId)?.name ?? '');
      },
      'configs/connect': () => {
        // By name it comes before the one the cashier sells for.
        poses.unshift(posOf('pos-0', 'Агуулах'));

        return { id: 'pos-0', name: 'Агуулах' };
      },
    });
    await openedWhileSelling();

    expect(words()).toContain('shop.example.mn');

    await press('Холбох');

    expect(words()).toContain('«Агуулах» касс холбогдлоо');
    expect(words()).toContain('нэвтрэх цонхноос сонгоно уу');
    expect(document.title).toBe('Салбар дэлгүүр');
    expect(words()).toContain(WITH_CART);
  });

  it('doesn’t take the Enter of the next scan for its button', async () => {
    const sent = standInHub();

    await openedWhileSelling();

    expect(document.querySelector('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(button('Холбох'));

    await scan('4865000000011');

    expect(connectCalls(sent)).toEqual([]);
    expect(words()).toContain('shop.example.mn');
  });

  it('is put away with the cart as it was', async () => {
    const sent = standInHub();

    await openedWhileSelling();
    await press('Хаах');

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(connectCalls(sent)).toEqual([]);
    expect(words()).toContain(WITH_CART);
  });
});
