/** The longest between two keys of one scan: no one types so fast. */
const GAP_MS = 50;

/** The fewest characters a barcode has. */
const SHORTEST = 4;

type Key = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'timeStamp'>;

/**
 * The character a scanner meant by a key. It types as on an English keyboard, so with the computer's
 * in Mongolian Windows gives `№` for 1, `й` for A and `е` for a dash: a key that gives no digit or
 * Latin letter is read by its place. A sign typed with Shift, as `$`, stays what it is.
 */
const characterOf = ({ key, code, shiftKey }: Omit<Key, 'timeStamp'>) => {
  if (key.length !== 1) return '';

  if (/[\dA-Z]/iu.test(key)) return key;

  const letter = /^Key([A-Z])$/u.exec(code)?.[1];

  if (letter) return shiftKey ? letter : letter.toLowerCase();

  if (shiftKey) return key;

  return code === 'Minus' ? '-' : (/^(?:Digit|Numpad)(\d)$/u.exec(code)?.[1] ?? key);
};

/** Tells a scan from typing by how fast its keys come. */
export const createScanner = () => {
  let code = '';
  let last = 0;

  return {
    /** Takes a key; the whole barcode once its Enter comes, else null. */
    read: (key: Key) => {
      // When it was pressed, not when a busy tablet comes to it: that would cut a barcode in two.
      if (key.timeStamp - last > GAP_MS) code = '';

      last = key.timeStamp;

      if (key.key !== 'Enter') {
        code += characterOf(key);

        return null;
      }

      const scanned = code;

      code = '';

      return scanned.length < SHORTEST ? null : scanned;
    },
    /** What came until now was not for the cart. */
    forget: () => {
      code = '';
    },
  };
};
