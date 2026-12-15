import type { Outputs } from '@retail/pos-server';
import { z } from 'zod';
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from '@/lib/constants';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

export type OrderLog = Outputs['logs']['list']['logs'][number];

type Tone = 'info' | 'secondary' | 'warning' | 'success' | 'destructive';

export const ORDER_LOG_SOURCES: Record<OrderLog['source'], { label: string; tone: Tone }> = {
  order: { label: 'Захиалга', tone: 'info' },
  cart: { label: 'Сагс', tone: 'secondary' },
  cover: { label: 'Хаалт', tone: 'warning' },
};

export const ORDER_LOG_ACTIONS: Record<OrderLog['action'], { label: string; tone: Tone }> = {
  create: { label: 'Үүсгэсэн', tone: 'success' },
  update: { label: 'Өөрчилсөн', tone: 'info' },
  cancel: { label: 'Цуцалсан', tone: 'destructive' },
  return: { label: 'Буцаалт', tone: 'warning' },
  delete: { label: 'Устгасан', tone: 'destructive' },
};

export const logTarget = (log: OrderLog) => {
  if (log.coverId) return 'Хаалт';

  if (log.orderId) return log.orderNumber ?? 'Захиалга';

  return 'Сагс';
};

export const logReference = (log: OrderLog) =>
  log.coverId ?? log.orderNumber ?? log.orderId ?? log.cartId ?? '';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isEmptyValue = (value: unknown): boolean => {
  if (value === null || value === undefined || value === '') return true;

  if (Array.isArray(value)) return !value.length;

  if (isRecord(value)) return Object.values(value).every(isEmptyValue);

  return false;
};

const valueText = (value: unknown): string => {
  if (isEmptyValue(value)) return '—';

  if (typeof value === 'boolean') return value ? 'Тийм' : 'Үгүй';

  if (typeof value === 'string' || typeof value === 'number') return String(value);

  return JSON.stringify(value);
};

export const objectEntries = (value: unknown): [string, unknown][] | null =>
  isRecord(value) ? Object.entries(value).filter(([, entry]) => !isEmptyValue(entry)) : null;

const FIELD_LABELS: Record<string, string> = {
  status: 'Төлөв',
  totalAmount: 'Нийт дүн',
  directDiscount: 'Хөнгөлөлт',
  directIsAmount: 'Хөнгөлөлт дүнгээр',
  buyerName: 'Харилцагч',
  type: 'Захиалгын төрөл',
  billType: 'Баримтын төрөл',
  registerNumber: 'Регистрийн дугаар',
  slotCode: 'Ширээ',
  dueAt: 'Дуусах огноо',
  description: 'Тайлбар',
  isPre: 'Урьдчилсан захиалга',
  couponCode: 'Купон',
  returnInfo: 'Буцаалт',
  cashAmount: 'Бэлнээр',
  paidAmounts: 'Төлбөр',
  returnedAt: 'Огноо',
  returnedBy: 'Буцаасан',
  beginAt: 'Эхэлсэн',
  endAt: 'Дууссан',
  details: 'Задаргаа',
};

const BILL_TYPE_LABELS: Record<string, string> = {
  person: 'Иргэн',
  company: 'Байгууллага',
  inner: 'Дотоод',
};

const MONEY_FIELDS = new Set(['totalAmount', 'cashAmount']);

const USER_FIELDS = new Set(['userId', 'returnedBy']);

export type LogFormat = {
  currency: string;
  userName: (userId: string) => string;
  paymentName: (type: string) => string;
};

const PaidAmounts = z.array(z.object({ type: z.string(), amount: z.number() }));

const CoverParts = z.array(
  z.object({ paidType: z.string(), expected: z.number(), counted: z.number() }),
);

const DATE_FIELDS = new Set(['dueAt', 'returnedAt', 'beginAt', 'endAt']);

const labelOf = (labels: Record<string, string>, value: string) =>
  Object.hasOwn(labels, value) ? labels[value] : undefined;

export const fieldLabel = (field: string) => labelOf(FIELD_LABELS, field) ?? field;

export const discountIsAmount = (log: OrderLog, side: 'oldValue' | 'newValue') =>
  log.changes.find((change) => change.field === 'directIsAmount')?.[side] === true;

const numberText = (field: string, value: number, currency: string, isAmount: boolean) => {
  if (MONEY_FIELDS.has(field) || (field === 'directDiscount' && isAmount))
    return formatMoney(value, currency);

  if (field === 'directDiscount') return `${value}%`;

  return valueText(value);
};

const paidText = (value: unknown, format: LogFormat) => {
  const parsed = PaidAmounts.safeParse(value);

  if (!parsed.success || !parsed.data.length) return undefined;

  return parsed.data
    .map((paid) => `${format.paymentName(paid.type)} ${formatMoney(paid.amount, format.currency)}`)
    .join(', ');
};

const coverPartsText = (value: unknown, format: LogFormat) => {
  const parsed = CoverParts.safeParse(value);

  if (!parsed.success || !parsed.data.length) return undefined;

  const money = (amount: number) => formatMoney(amount, format.currency);

  return parsed.data
    .map(
      (part) =>
        `${format.paymentName(part.paidType)}: тоолсон ${money(part.counted)} / систем ${money(part.expected)}`,
    )
    .join('; ');
};

export const formatValue = (
  field: string,
  value: unknown,
  format: LogFormat,
  isAmount = false,
): string => {
  if (typeof value === 'number') return numberText(field, value, format.currency, isAmount);

  if (field === 'paidAmounts') return paidText(value, format) ?? valueText(value);

  if (field === 'details') return coverPartsText(value, format) ?? valueText(value);

  if (typeof value !== 'string') return valueText(value);

  if (USER_FIELDS.has(field)) return format.userName(value);

  if (field === 'type') return labelOf(ORDER_TYPE_LABELS, value) ?? value;

  if (field === 'status') return labelOf(ORDER_STATUS_LABELS, value) ?? value;

  if (field === 'billType') return labelOf(BILL_TYPE_LABELS, value) ?? value;

  if (DATE_FIELDS.has(field) && !Number.isNaN(Date.parse(value)))
    return formatDate(new Date(value));

  return valueText(value);
};

const ITEM_FIELDS = new Set(['items', 'itemActions']);

export const fieldChanges = (log: OrderLog) =>
  log.changes.filter(
    (change) =>
      !ITEM_FIELDS.has(change.field) &&
      !(isEmptyValue(change.oldValue) && isEmptyValue(change.newValue)) &&
      valueText(change.oldValue) !== valueText(change.newValue),
  );

const LogItem = z.object({
  id: z.string(),
  productId: z.string(),
  name: z.string().optional(),
  quantity: z.number(),
  unitPrice: z.number(),
  discount: z.number().optional(),
  description: z.string().nullish(),
  status: z.enum(['new', 'confirm', 'done']).optional(),
});

const ItemAction = z.object({
  itemId: z.string(),
  productId: z.string(),
  productName: z.string().optional(),
  action: z.string(),
  beforeCount: z.number(),
  afterCount: z.number(),
});

const listOf = <T>(schema: z.ZodType<T>, value: unknown): T[] =>
  Array.isArray(value)
    ? value.flatMap((one) => {
        const parsed = schema.safeParse(one);

        return parsed.success ? [parsed.data] : [];
      })
    : [];

export const itemChanges = (log: OrderLog) => {
  const items = log.changes.find((change) => change.field === 'items');
  const actions = log.changes.find((change) => change.field === 'itemActions')?.newValue;

  if (!items) return null;

  return {
    before: listOf(LogItem, items.oldValue),
    after: listOf(LogItem, items.newValue),
    actions: listOf(ItemAction, actions),
  };
};

export const changeSummary = (log: OrderLog, format: LogFormat) => {
  const total = fieldChanges(log).find((change) => change.field === 'totalAmount');
  const items = itemChanges(log);
  const parts: string[] = [];

  if (total) {
    parts.push(
      isEmptyValue(total.oldValue)
        ? `Дүн ${formatValue(total.field, total.newValue, format)}`
        : `Дүн ${formatValue(total.field, total.oldValue, format)} → ${formatValue(total.field, total.newValue, format)}`,
    );
  }

  if (items) parts.push(`Бараа ${items.before.length} → ${items.after.length}`);

  return parts.join(' · ');
};
