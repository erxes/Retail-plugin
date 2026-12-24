// What a shop sets its till up with: the link erxes shows, the one its page opens the app with, or
// the code under the QR.

/** A code as erxes makes it: without 0, 1, I, L and O, which are read as each other. */
const CODE = /^[2-9A-HJKMNP-Z]{10}$/u;

/** Cyrillic letters drawn like the code's, which a keyboard left in Mongolian types for them. */
const LOOKALIKES: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Ү: 'Y',
  Х: 'X',
};

/** The letters and digits typed, in capitals, with the letters drawn like a code's as the code's own. */
const lettersOf = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/[А-ЯҮ]/gu, (letter) => LOOKALIKES[letter] ?? letter);

/** The code in any case, with spaces, dashes or a full stop after it; null when it is none. */
const codeOf = (typed: string) => {
  const code = lettersOf(typed);

  return CODE.test(code) ? code : null;
};

/** A whole address, or null: `URL.parse`, which a tablet's older WebView doesn't have. */
const parsed = (text: string) => {
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

/** An http or https address without a slash at its end, or null. */
const addressOf = (text: string) => {
  const address = parsed(text);

  if (!address) return null;

  const { protocol, hostname, origin, pathname } = address;
  const named = hostname.includes('.') || hostname === 'localhost';

  return /^https?:$/u.test(protocol) && named ? `${origin}${pathname}`.replace(/\/+$/u, '') : null;
};

/** The address without the setup page's own path, as `{address}/pos` is what a browser shows. */
const withoutPage = (address: string | null) => address?.replace(/\/pos$/u, '') ?? null;

/**
 * This device, or one of the store's own network by its address: nobody gives out a certificate for
 * those, so an erxes there speaks plain http.
 */
const OWN_NETWORK =
  /^(?:localhost|(?:10|127)(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})$/u;

/** The address of the shop's erxes as typed, whole with its http:// or https://; null when it is none. */
export const typedAddress = (typed: string) => {
  const text = typed.trim();

  if (text.includes('://')) return withoutPage(addressOf(text));

  const host = parsed(`http://${text}`)?.hostname ?? '';

  return withoutPage(addressOf(`${OWN_NETWORK.test(host) ? 'http' : 'https'}://${text}`));
};

/** What sets a till up: whose POS, and the code that lets this device in. */
export interface Setup {
  url: string;
  code: string;
}

/**
 * Reads a link or a code out of what was typed, pasted, scanned or opened; `url` is null with a bare
 * code, whose address has to be asked. Null when there is neither.
 */
export const readSetup = (text: string): Setup | { url: null; code: string } | null => {
  const written = /(?:https?|erxes-pos):\/\/\S+/iu.exec(text)?.[0];

  if (!written) {
    const code = codeOf(text);

    return code ? { url: null, code } : null;
  }

  const link = parsed(written);

  if (!link) return null;

  const { protocol, origin, pathname, hash, searchParams } = link;
  const ofApp = protocol === 'erxes-pos:';
  const code = codeOf(ofApp ? (searchParams.get('code') ?? '') : hash);

  const url = ofApp
    ? addressOf(searchParams.get('url') ?? '')
    : withoutPage(addressOf(`${origin}${pathname}`));

  return code && url ? { url, code } : null;
};

const NOT_IN_CODES = 'Код дотор 0, O, 1, I, L байдаггүй.';

/** Written as a code is: letters, digits, spaces and dashes alone. An address has a full stop. */
const LIKE_CODE = /^[\p{L}\p{N}\p{Pd}\s]+$/u;

/** What to do about typed text that has neither a link nor a code in it, for whoever typed it. */
export const setupProblem = (typed: string) => {
  const letters = lettersOf(typed);

  // Neither an address nor a code has these: the keyboard was left in Mongolian.
  if (/\p{Script=Cyrillic}/u.test(letters))
    return `Гарын хэлийг англи болгоод дахин бичнэ үү. ${NOT_IN_CODES}`;

  if (LIKE_CODE.test(typed) && /[01OIL]/u.test(letters))
    return `${NOT_IN_CODES} Кодоо шалгаад дахин бичнэ үү.`;

  return 'Холбоосыг бүтнээр нь, эсвэл 10 тэмдэгттэй кодоо оруулна уу.';
};
