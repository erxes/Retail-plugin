import { randomInt } from 'node:crypto';
import { config } from '#/config.ts';
import type { Tx } from '#/db/client.ts';
import { posSetupCodes } from '#/db/schema.ts';
import { hashOf } from '../tokens.ts';

// A manager makes a code in the web for each new till, and the device sends it back (`connect.ts`).
// It is short enough to type, so it works for a day and for one device.

/** The letters of a code: none that is read as another, such as 0 and O. */
export const CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const CODE_LENGTH = 10;

const GOOD_FOR_MS = 24 * 60 * 60_000;

/** Cyrillic letters drawn like a code's own: what a Mongolian keyboard types for them. */
export const LOOKALIKES: Record<string, string> = {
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

const OTHER_LETTERS = new RegExp(`[^${CODE_LETTERS}]`, 'gu');

/** The code someone typed, in any case and with any spaces or dashes; null when it can be none. */
export const codeFrom = (typed: string) => {
  const code = typed
    .toUpperCase()
    .replaceAll(/./gu, (letter) => LOOKALIKES[letter] ?? letter)
    .replaceAll(OTHER_LETTERS, '');

  return code.length === CODE_LENGTH ? code : null;
};

/** Where a device sets itself up: the page of `page.ts`. */
export const SETUP_PATH = '/pos';

/**
 * Makes a code for the POS, and the link to open on the device. The link has the code after its
 * `#`, which a browser sends to no server, so no log keeps it.
 */
export const newSetupCode = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  posId: string,
) => {
  const code = Array.from({ length: CODE_LENGTH }, () =>
    CODE_LETTERS.charAt(randomInt(CODE_LETTERS.length)),
  ).join('');

  const expiresAt = new Date(Date.now() + GOOD_FOR_MS);

  await tx.insert(posSetupCodes).values({
    codeHash: hashOf(code),
    posOrgId: member.orgId,
    posId,
    createdBy: member.userId,
    expiresAt,
  });

  return { code, link: `${config.publicUrl}${SETUP_PATH}#${code}`, expiresAt };
};
