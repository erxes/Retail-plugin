import { describe, expect, it } from 'vite-plus/test';
import { readSetup, setupProblem, typedAddress } from '../setupLink';

const CODE = 'K7QF3MWX9P';

describe('what a till is set up with', () => {
  it.each([
    ['the link erxes shows', `https://shop.example.mn/pos#${CODE}`, 'https://shop.example.mn'],
    [
      'one under a path',
      `https://example.mn/apps/retail/pos#${CODE}`,
      'https://example.mn/apps/retail',
    ],
    [
      'one with its code written out',
      'https://shop.example.mn/pos#k7qf3-mwx9p',
      'https://shop.example.mn',
    ],
    ['one of a retail on a port', `http://localhost:3391/pos#${CODE}`, 'http://localhost:3391'],
    [
      'the link its page opens the app with',
      `erxes-pos://connect?url=${encodeURIComponent('https://example.mn/apps/retail')}&code=${CODE}`,
      'https://example.mn/apps/retail',
    ],
    [
      'the app’s link to a retail whose own path ends as the page’s does',
      `erxes-pos://connect?url=${encodeURIComponent('https://example.mn/pos')}&code=${CODE}`,
      'https://example.mn/pos',
    ],
    [
      'a whole message pasted with the link in it',
      `Кассаа холбоно уу:\n https://shop.example.mn/pos#${CODE}. Баярлалаа`,
      'https://shop.example.mn',
    ],
  ])('reads %s', (_what, text, url) => {
    expect(readSetup(text)).toEqual({ url, code: CODE });
  });

  it.each([
    ['as it is shown', 'K7QF3-MWX9P'],
    ['without its dash', 'K7QF3MWX9P'],
    ['in small letters, with spaces', '  k7qf3 mwx9p '],
    ['with a dash a tablet made longer', 'K7QF3—MWX9P'],
    ['with letters a keyboard left in Mongolian typed', 'К7QF3-МWХ9Р'],
  ])('reads a code %s, whose address is still to be asked', (_how, text) => {
    expect(readSetup(text)).toEqual({ url: null, code: CODE });
  });

  it.each([
    ['nothing', ''],
    ['a code one short', 'K7QF3-MWX9'],
    ['a code with a letter no code has', 'K7QF3-MWX9O'],
    ['the page’s address without its code', 'https://shop.example.mn/pos'],
    ['an app’s link without a code', 'erxes-pos://connect?url=https%3A%2F%2Fshop.example.mn'],
    [
      'an app’s link to no web address',
      `erxes-pos://connect?url=javascript%3Aalert(1)&code=${CODE}`,
    ],
    ['a word', 'сайн байна уу'],
  ])('finds none in %s', (_what, text) => {
    expect(readSetup(text)).toBeNull();
  });
});

describe('the address typed beside a code', () => {
  it.each([
    ['shop.example.mn', 'https://shop.example.mn'],
    [' https://shop.example.mn/ ', 'https://shop.example.mn'],
    ['example.mn/apps/retail/', 'https://example.mn/apps/retail'],
    ['http://192.168.1.10:3391', 'http://192.168.1.10:3391'],
    ['192.168.1.10:3391', 'http://192.168.1.10:3391'],
    ['10.0.0.5', 'http://10.0.0.5'],
    ['172.16.4.2:3391/pos', 'http://172.16.4.2:3391'],
    ['localhost:3391', 'http://localhost:3391'],
    ['172.32.0.1', 'https://172.32.0.1'],
    ['10.example.mn', 'https://10.example.mn'],
    ['https://shop.example.mn/pos', 'https://shop.example.mn'],
  ])('%s is %s', (typed, address) => {
    expect(typedAddress(typed)).toBe(address);
  });

  it.each(['', 'shop', 'ftp://shop.example.mn', 'дэлгүүр'])('%s is none', (typed) => {
    expect(typedAddress(typed)).toBeNull();
  });
});

describe('what is wrong with typed text that is no link or code', () => {
  it.each([
    ['a code on a keyboard in Mongolian', 'о7фө3-мцч9з', 'Гарын хэлийг англи болгоод'],
    ['a code with a 0', 'K7QF3-MWX90', 'Код дотор 0, O, 1, I, L байдаггүй'],
    ['a code one short', 'K7QF3-MWX9', 'Холбоосыг бүтнээр нь'],
    ['an address alone, whatever its letters', 'retail.example.mn/pos', 'Холбоосыг бүтнээр нь'],
    ['nothing', '', 'Холбоосыг бүтнээр нь'],
  ])('%s', (_what, typed, says) => {
    expect(setupProblem(typed)).toContain(says);
  });
});
