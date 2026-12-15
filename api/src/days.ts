import { type Column, sql } from 'drizzle-orm';
import { z } from 'zod';

const DAY_MS = 86_400_000;

const knownZone = (zone: string) => {
  try {
    return Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
};

export const TimeZone = z
  .string()
  .regex(/^[A-Za-z][\w+/-]*$/, 'A time zone is a name, such as Asia/Ulaanbaatar')
  .refine(knownZone, { message: 'Unknown time zone' });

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

/** Gem's and Бүтэн Оргил's days: delivery days, cut-offs, today's board and a rep's day. */
export const LOCAL_ZONE = 'Asia/Ulaanbaatar';

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** 1 Monday … 7 Sunday, as zones keep their delivery days. */
export const isoWeekday = (day: string) => new Date(Date.parse(day)).getUTCDay() || 7;

export const hourIn = (at: Date, zone: string) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(
      at,
    ),
  );

/** The start of a local day, as a moment. */
export const startOfDay = (day: string, zone: string) =>
  sql`(${day}::date)::timestamp at time zone ${zone}`;

const offsetMinutes = (day: string, zone: string) => {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(new Date(`${day}T12:00:00Z`))
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';

  const [, sign = '+', hours = '0', minutes = '0'] = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name) ?? [];

  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
};

/** The moment a local day reaches an hour: 18:00 on 2027-03-09 in Ulaanbaatar is 10:00 UTC. */
export const momentIn = (day: string, hour: number, zone: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + (hour * 60 - offsetMinutes(day, zone)) * 60_000);
