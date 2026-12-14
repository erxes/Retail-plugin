import { escapeLike } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { type Column, ilike, or, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { documentCounters, type NUMBER_SERIES } from '#/db/schema.ts';

type Series = (typeof NUMBER_SERIES)[number];

const PREFIX: Record<Series, string> = {
  receipt: 'ОР',
  issue: 'ЗА',
  transfer: 'ШИ',
  adjustment: 'АК',
  count: 'ТО',
  purchase_order: 'ХА',
  pos_order: 'ПО',
  rep_order: 'БЗ',
  portal_order: 'ДЗ',
  transfer_order: 'ШЗ',
  return: 'БЦ',
  trip: 'РС',
};

const LOOKALIKES: Record<string, string> = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
  Y: 'У',
};

export const numberOrNoteMatch = (number: Column, note: Column, search: string | undefined) => {
  if (!search) return undefined;

  const cyrillic = search
    .toUpperCase()
    .replaceAll(/[A-Z]/g, (letter) => LOOKALIKES[letter] ?? letter);

  return or(
    ilike(number, `%${escapeLike(search)}%`),
    ilike(number, `%${escapeLike(cyrillic)}%`),
    ilike(note, `%${escapeLike(search)}%`),
  );
};

export const nextNumber = async (tx: Tx, orgId: string, series: Series) => {
  const [row] = await tx
    .insert(documentCounters)
    .values({ orgId, kind: series, last: 1 })
    .onConflictDoUpdate({
      target: [documentCounters.orgId, documentCounters.kind],
      set: { last: sql`${documentCounters.last} + 1` },
    })
    .returning({ last: documentCounters.last });

  if (!row) throw new ORPCError('INTERNAL_SERVER_ERROR');

  return `${PREFIX[series]}-${String(row.last).padStart(6, '0')}`;
};
