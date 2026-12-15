import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

/** Whether `password` matches a `scrypt$<salt>$<key>` hash from the retail API's POS settings. */
export const passwordMatches = async (password: string, hash: string) => {
  const [scheme, salt, key] = hash.split('$');

  if (scheme !== 'scrypt' || !salt || !key) return false;

  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), expected.length);

  return actual instanceof Buffer && actual.length === expected.length
    ? timingSafeEqual(actual, expected)
    : false;
};
