import { scryptAsync } from '@noble/hashes/scrypt.js';
import { z } from 'zod';

/** The cost retail makes its hashes with, Node's default (api/src/modules/pos/tokens.ts). */
const COST = { N: 16_384, r: 8, p: 1 };

/** How long the check holds the hub at a time in Node: other devices' calls are answered between. */
const HOLD_MS = 25;

/** Compares every byte, so how long it takes says nothing of where they differ. */
const sameBytes = (one: Uint8Array, other: Uint8Array) =>
  one.length === other.length &&
  one.reduce((differs, byte, index) => differs | (byte ^ (other[index] ?? 0)), 0) === 0;

/** Whether `password` matches a `scrypt$<salt>$<key>` hash from the retail API's POS settings. */
export const passwordMatches = async (password: string, hash: string) => {
  const [scheme, salt, key] = hash.split('$');

  if (scheme !== 'scrypt' || !salt || !key) return false;

  const expected = z.util.base64urlToUint8Array(key);

  const actual = await scryptAsync(password, z.util.base64urlToUint8Array(salt), {
    ...COST,
    dkLen: expected.length,
    asyncTick: HOLD_MS,
  });

  return sameBytes(actual, expected);
};
