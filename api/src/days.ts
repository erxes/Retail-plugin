import { type Column, sql } from 'drizzle-orm';
import { z } from 'zod';

const DAY_MS = 86_400_000;

export const TimeZone = z
  .string()
  .refine((zone) => zone === 'UTC' || Intl.supportedValuesOf('timeZone').includes(zone), {
    message: 'Unknown time zone',
  });

export const localDay = (column: Column, zone: string) =>
  sql<string>`to_char((${column} at time zone ${zone})::date, 'YYYY-MM-DD')`;

export const withinDays = (column: Column, zone: string, days: number) =>
  sql`${column} >= (date_trunc('day', now() at time zone ${zone}) - make_interval(days => ${days - 1})) at time zone ${zone}`;

export const dayIn = (at: Date, zone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(at);

export const lastDays = (zone: string, days: number) => {
  const today = Date.parse(dayIn(new Date(), zone));

  return Array.from({ length: days }, (_, index) =>
    new Date(today - (days - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
};
