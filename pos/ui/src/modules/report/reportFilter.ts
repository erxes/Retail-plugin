import { parseAsArrayOf, parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { useConfig } from '@/hooks/useConfig';
import type { ReportDateType } from '@/lib/types';
import { parseDateRange } from '@/modules/filters/dateRange';
import type { FilterOption } from '@/modules/filters/SelectFilter';

const DATE_TYPE_LABELS: Record<ReportDateType, string> = {
  paid: 'Төлсөн',
  created: 'Үүсгэсэн',
  modified: 'Сүүлд өөрчилсөн',
  due: 'Гүйцэтгэх',
  close: 'Хаагдсан',
  return: 'Буцаасан',
};

const DATE_TYPES = [
  'paid',
  'created',
  'modified',
  'due',
  'close',
  'return',
] as const satisfies readonly ReportDateType[];

export const DATE_TYPE_OPTIONS: FilterOption[] = DATE_TYPES.map((value) => ({
  value,
  label: DATE_TYPE_LABELS[value],
}));

export const LABELS = {
  users: 'Ажилчид',
  dateType: 'Огнооны төрөл',
  date: 'Хугацаа',
  time: 'Цаг',
};

const TIME = '([01]\\d|2[0-3]):[0-5]\\d';

export const TIME_RANGE = new RegExp(`^${TIME}-${TIME}$`);

export const DEFAULT_TIME = '00:00-23:59';

export const ALL_USERS = 'all';

export const reportQuery = {
  users: parseAsArrayOf(parseAsString),
  dateType: parseAsStringLiteral(DATE_TYPES),
  date: parseAsString,
  time: parseAsString,
};

export const useReportFiltered = () => {
  const [query] = useQueryStates(reportQuery);

  return Object.values(query).some((value) => value !== null);
};

export const splitTimeRange = (value: string | null) => {
  const [start = '00:00', end = '23:59'] = (
    value && TIME_RANGE.test(value) ? value : DEFAULT_TIME
  ).split('-');

  return { start, end };
};

const at = (day: Date, time: string, endOfMinute: boolean) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const date = new Date(day);

  date.setHours(hours, minutes, endOfMinute ? 59 : 0, endOfMinute ? 999 : 0);

  return date;
};

export const usersOf = (users: string[] | null, meId: string) => {
  if (users?.includes(ALL_USERS)) return [];

  return users ?? [meId];
};

export type ReportRequest =
  | { userIds: string[]; dateType: ReportDateType; from: Date; to: Date; error?: undefined }
  | { error: string };

export const useReportRequest = (): ReportRequest => {
  const { user } = useConfig();
  const [query] = useQueryStates(reportQuery);
  const range = parseDateRange(query.date ?? 'today') ?? parseDateRange('today');
  const { start, end } = splitTimeRange(query.time);

  if (!range) return { error: 'Огноо буруу байна' };

  const from = at(range.from, start, false);
  const to = at(range.to, end, true);

  if (from > to) return { error: 'Дуусах хугацаа эхлэхээс хойш байх ёстой' };

  return { userIds: usersOf(query.users, user.id), dateType: query.dateType ?? 'paid', from, to };
};
