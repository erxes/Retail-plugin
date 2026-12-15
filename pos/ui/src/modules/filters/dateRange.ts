import {
  endOfDay,
  format,
  isSameDay,
  isValid,
  parseISO,
  startOfDay,
  subDays,
  subMonths,
} from 'date-fns';
import { toIsoDay } from 'erxes-ui';

export type DateRange = { from: Date; to: Date };

export const DATE_PRESETS: Record<string, { label: string; range: (today: Date) => DateRange }> = {
  today: { label: 'Өнөөдөр', range: (today) => ({ from: startOfDay(today), to: endOfDay(today) }) },
  'last-1-day': {
    label: 'Сүүлийн 1 өдөр',
    range: (today) => ({ from: startOfDay(subDays(today, 1)), to: endOfDay(today) }),
  },
  'last-3-days': {
    label: 'Сүүлийн 3 өдөр',
    range: (today) => ({ from: startOfDay(subDays(today, 3)), to: endOfDay(today) }),
  },
  'last-7-days': {
    label: 'Сүүлийн 7 өдөр',
    range: (today) => ({ from: startOfDay(subDays(today, 7)), to: endOfDay(today) }),
  },
  'last-3-months': {
    label: 'Сүүлийн 3 сар',
    range: (today) => ({ from: startOfDay(subMonths(today, 3)), to: endOfDay(today) }),
  },
  'in-the-past': {
    label: 'Бүх хугацаанд',
    range: (today) => ({ from: new Date(1979, 0, 1), to: endOfDay(today) }),
  },
};

const presetOf = (token: string) =>
  Object.hasOwn(DATE_PRESETS, token) ? DATE_PRESETS[token] : undefined;

export const rangeToken = ({ from, to }: DateRange) => `${toIsoDay(from)},${toIsoDay(to)}`;

const dayOf = (value: string | undefined) => {
  const day = value ? parseISO(value) : undefined;

  return day && isValid(day) ? day : undefined;
};

export const parseDateRange = (token: string | null | undefined): DateRange | undefined => {
  if (!token) return undefined;

  const preset = presetOf(token);

  if (preset) return preset.range(new Date());

  const [fromValue, toValue] = token.split(',');
  const from = dayOf(fromValue);

  if (!from) return undefined;

  return { from: startOfDay(from), to: endOfDay(dayOf(toValue) ?? from) };
};

const day = (date: Date) => format(date, 'yyyy.MM.dd');

export const dateRangeLabel = (token: string | null) => {
  if (!token) return '';

  const preset = presetOf(token);

  if (preset) return preset.label;

  const range = parseDateRange(token);

  if (!range) return token;

  return isSameDay(range.from, range.to)
    ? day(range.from)
    : `${day(range.from)} – ${day(range.to)}`;
};
