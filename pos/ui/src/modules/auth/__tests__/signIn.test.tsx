import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { CASHIER, configOf, posOf } from '@/test/standIns';
import { appOf, button, ELSEWHERE, field, openTill, press, type, words } from '@/test/till';

const STORE = posOf('pos-1', 'Салбар дэлгүүр');
const MARKET = posOf('pos-2', 'Захын дэлгүүр');

const signIn = async () => {
  await type('Имэйл', 'cashier@shop.test');
  await type('Кассын нууц үг', 'Till-pass-1');
  await press('Нэвтрэх');
};

describe('a POS no one can sign in to yet', () => {
  it('says what to fill in in erxes, and signs in once that is done', async () => {
    let users = configOf('pos-1', STORE.name).users.slice(0, 0);
    let pulls = 0;

    standInHub({
      'configs/list': () => [{ ...STORE, pulledAt: new Date(pulls) }],
      'configs/current': () => ({ ...configOf('pos-1', STORE.name), users }),
      'configs/sync': () => {
        users = [CASHIER];
        pulls += 1;

        return { ...configOf('pos-1', STORE.name), users };
      },
    });
    await openTill({ signedIn: false });

    expect(words()).toContain('«Кассанд ажиллах хүмүүс»');
    expect(words()).toContain('«Кассын нууц үг»');
    expect(() => button('Нэвтрэх')).toThrow('No «Нэвтрэх»');

    await press('Тохиргоо татах');

    expect(field('Имэйл')).toBeDefined();
    expect(button('Нэвтрэх')).toBeDefined();
  });
});

/** A device with two POSes, whose hub answers their taking off with `remove`. */
const twoPoses = (remove: () => void = () => undefined) => {
  let poses = [STORE, MARKET];

  return standInHub({
    'configs/list': () => poses,
    'configs/remove': () => {
      remove();
      poses = [MARKET];

      return { id: STORE.id };
    },
  });
};

const removals = (sent: ReturnType<typeof standInHub>) =>
  sent.filter(({ path }) => path === 'configs/remove').map(({ input }) => input);

describe('taking a POS off the device', () => {
  it('asks first, then leaves the other POS to sign in to', async () => {
    const sent = twoPoses();

    await openTill({ signedIn: false });
    await press('Касс хасах');

    expect(words()).toContain('«Салбар дэлгүүр» кассыг энэ төхөөрөмжөөс хасах уу?');

    await press('Болих');

    expect(removals(sent)).toEqual([]);

    await press('Касс хасах');
    await press('Хасах');

    expect(removals(sent)).toEqual([{ posId: 'pos-1' }]);
    expect(words()).toContain('«Салбар дэлгүүр» кассыг хаслаа');
    expect(words()).toContain('Захын дэлгүүр');
    expect(() => button('Касс хасах')).toThrow('No «Касс хасах»');
  });

  it('says why it was refused, and keeps the POS', async () => {
    twoPoses(() => {
      throw new ORPCError('CONFLICT', { message: '3 борлуулалт erxes-д очоогүй байна' });
    });
    await openTill({ signedIn: false });
    await press('Касс хасах');
    await press('Хасах');

    expect(words()).toContain('3 борлуулалт erxes-д очоогүй байна');
    expect(button('Касс хасах')).toBeDefined();
  });

  it('is there for the admin selling at it, and signs them out', async () => {
    const admin = { ...CASHIER, isAdmin: true };
    const config = configOf('pos-1', STORE.name);

    twoPoses();
    standInHub({
      'configs/list': () => [STORE, MARKET],
      'configs/current': () => ({ ...config, pos: { ...config.pos, adminIds: [admin.id] } }),
      'auth/currentUser': () => admin,
      'configs/remove': () => ({ id: STORE.id }),
    });
    await openTill({ path: '/settings' });
    await press('Касс хасах');
    await press('Хасах');

    expect(localStorage.getItem('posSessionToken')).toBe('null');
    expect(words()).toContain('Тавтай морил');
  });

  it('is not offered while it is the only one', async () => {
    standInHub();
    await openTill({ signedIn: false });

    expect(() => button('Касс хасах')).toThrow('No «Касс хасах»');
  });
});

/** A hub that signs a cashier in. From another device it gives the config only after that. */
const guarded = () =>
  standInHub({
    'configs/list': () => [STORE, MARKET],
    'auth/login': () => ({ token: 'session-2' }),
  });

describe('a till opened from another device', () => {
  it('signs in with no config, and only then asks for it', async () => {
    const sent = guarded();

    await openTill({ signedIn: false, at: ELSEWHERE });

    expect(sent.map(({ path }) => path)).not.toContain('configs/current');

    await signIn();

    const asked = sent.filter(({ path }) => path === 'configs/current');

    expect(new Set(asked.map(({ session }) => session))).toEqual(new Set(['Bearer session-2']));
    expect(words()).toContain('Сагс хоосон');
  });

  it('goes back to the sign-in at once when its session is over', async () => {
    standInHub({
      'configs/current': () => {
        throw new ORPCError('UNAUTHORIZED', { message: 'Нэвтэрнэ үү' });
      },
      'auth/currentUser': () => {
        throw new ORPCError('UNAUTHORIZED', { message: 'Нэвтэрнэ үү' });
      },
    });
    await openTill({ at: ELSEWHERE });

    expect(button('Нэвтрэх')).toBeDefined();
  });

  it('has nothing that sets the till up, but where to do it', async () => {
    guarded();
    await openTill({ signedIn: false, at: ELSEWHERE });

    for (const name of ['Касс нэмэх', 'Касс хасах', 'Тохиргоо татах'])
      expect(() => button(name)).toThrow(`No «${name}»`);

    expect(words()).toContain('erxes POS апп суусан кассын төхөөрөмж дээр хийнэ');
  });

  it('waits for a till that isn’t connected yet, with nothing to type', async () => {
    standInHub({ 'configs/list': () => [] });
    await openTill({ signedIn: false, at: ELSEWHERE });

    expect(words()).toContain('Касс холбогдоогүй байна');
    expect(document.querySelector('input')).toBeNull();
    expect(() => button('Холбох')).toThrow('No «Холбох»');
  });

  it('is the till itself in its app, whatever the page’s address', async () => {
    guarded();
    await openTill({ signedIn: false, at: ELSEWHERE, app: appOf() });

    expect(button('Касс нэмэх')).toBeDefined();
  });
});
