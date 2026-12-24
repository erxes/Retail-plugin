import { ORPCError } from '@orpc/client';
import { formatter } from 'erxes-ui';
import { getI18n } from 'react-i18next';
import { z } from 'zod';
import refusals from './mn/refusals.json';

// Retail's API says why it refuses in English, for scripts too. A member reads it in Mongolian
// here, once for every page: a refusal comes to the pages already in their words.

const REFUSALS = new Map(Object.entries(refusals));

const tugrik = (minor: string) => `${formatter('mn').number(Math.round(Number(minor) / 100))}₮`;

/** Refusals that name a product, an amount or a permission. */
const NAMED: [RegExp, (named: string) => string][] = [
  [/^No such product: (.+)$/u, () => 'Бараа жагсаалтад алга'],
  [/^The product (.+) is archived$/u, (name) => `${name}: архивлагдсан бараа`],
  [/^(.+) is archived$/u, (name) => `${name}: архивлагдсан`],
  [/^(.+) has no price$/u, (name) => `${name}: үнэ тогтоогоогүй байна`],
  [
    /^(.+) is alcohol: only a licensed store buys it$/u,
    (name) => `${name}: архины зөвшөөрөлгүй дэлгүүрт зарахгүй`,
  ],
  [/^(.+) is not in use$/u, (plate) => `${plate}: идэвхгүй машин`],
  [
    /^(\S+) leaves from another warehouse$/u,
    (number) => `${number}: өөр агуулахаас гарах захиалга`,
  ],
  [/^The driver owes (\d+)$/u, (owed) => `Жолоочийн өгөх нь ${tugrik(owed)}: түүнээс ихгүй`],
  [
    /^The payments come to more than the (\d+) it costs$/u,
    (cost) => `Төлбөр захиалгын дүнгээс (${tugrik(cost)}) их байна`,
  ],
  [
    /^Without credit the buyer pays what they keep: (\d+)$/u,
    (cost) => `Зээлгүй тул бүтнээр нь авна: ${tugrik(cost)}`,
  ],
  [
    /^The shop pays (\d+) on delivery; .+$/u,
    (cost) => `Дэлгүүр ${tugrik(cost)} бүтнээр төлнө. Дутуу өгөхийг менежер шийднэ`,
  ],
  [/^Points are spent whole: each is worth (\d+)$/u, (worth) => `Нэг оноо ${tugrik(worth)}`],
  [/^You need the (.+) permission$/u, () => 'Танд энэ ажлын эрх алга: админаас эрх аваарай'],
  [
    /^The eBarimt config (.+) is turned off$/u,
    (name) => `И-баримтын «${name}» тохиргоо унтраалттай`,
  ],
  [
    /^erxes (.+) could not be reached\..*$/u,
    () => 'erxes хариу өгсөнгүй. Түр хүлээгээд дахин оролдоно уу',
  ],
];

const Issues = z.object({ issues: z.array(z.object({ message: z.string() })).min(1) });

const mongolian = (message: string): string | undefined => {
  const known = REFUSALS.get(message);

  if (known) return known;

  for (const [pattern, words] of NAMED) {
    const named = pattern.exec(message)?.[1];

    if (named) return words(named);
  }

  // One order of a trip refused: its number stays in front.
  const [, number, rest = ''] = /^([A-Z]+-\d+): (.+)$/u.exec(message) ?? [];
  const about = number ? mongolian(rest) : undefined;

  return about && `${number}: ${about}`;
};

const inMongolian = () => getI18n().language.startsWith('mn');

/** Why something failed, as a record keeps it, in the member's language; other words as they came. */
export const whyInMemberWords = (why: string) =>
  (inMongolian() ? mongolian(why) : undefined) ?? why;

/** A refusal of the API in the member's language; anything else as it came. */
export const inMemberWords = (error: unknown) => {
  if (!(error instanceof ORPCError) || !inMongolian()) return error;

  const [issue] = Issues.safeParse(error.data).data?.issues ?? [];
  const message = (issue && mongolian(issue.message)) ?? mongolian(error.message);

  return message === undefined
    ? error
    : new ORPCError(error.code, {
        defined: error.defined,
        status: error.status,
        message,
        data: error.data,
        cause: error,
      });
};
