import { formatMoney } from '@/lib/money';
import {
  discountIsAmount,
  fieldChanges,
  fieldLabel,
  formatValue,
  itemChanges,
  type LogFormat,
  objectEntries,
  type OrderLog,
} from '@/modules/logs/orderLogUtils';

export type ChangeLine = {
  key: string;
  label: string;
  before?: string;
  after: string;
  tone?: 'added' | 'removed';
};

type LogLine = NonNullable<ReturnType<typeof itemChanges>>['after'][number];

const lineDiffs = (before: LogLine, after: LogLine, money: (amount: number) => string) => {
  const name = after.name || after.productId;
  const lines: ChangeLine[] = [];

  if (before.quantity !== after.quantity)
    lines.push({
      key: `count-${after.id}`,
      label: name,
      before: `${before.quantity} ширхэг`,
      after: `${after.quantity} ширхэг`,
    });

  if (before.unitPrice !== after.unitPrice)
    lines.push({
      key: `price-${after.id}`,
      label: `${name} · үнэ`,
      before: money(before.unitPrice),
      after: money(after.unitPrice),
    });

  return lines;
};

const itemLines = (log: OrderLog, money: (amount: number) => string): ChangeLine[] => {
  const items = itemChanges(log);

  if (!items) return [];

  const changed = items.after.flatMap((line): ChangeLine[] => {
    const before = items.before.find((old) => old.id === line.id);

    if (before) return lineDiffs(before, line, money);

    return [
      {
        key: `add-${line.id}`,
        label: line.name || line.productId,
        after: `${line.quantity} ширхэг нэмсэн`,
        tone: 'added',
      },
    ];
  });

  const removed = items.before
    .filter((old) => !items.after.some((line) => line.id === old.id))
    .map((old): ChangeLine => ({
      key: `remove-${old.id}`,
      label: old.name || old.productId,
      after: `${old.quantity} ширхэг хассан`,
      tone: 'removed',
    }));

  return [...changed, ...removed];
};

const fieldLines = (
  log: OrderLog,
  change: OrderLog['changes'][number],
  format: LogFormat,
): ChangeLine[] => {
  const label = fieldLabel(change.field);
  const before = objectEntries(change.oldValue);
  const after = objectEntries(change.newValue);

  if (!before && !after)
    return [
      {
        key: change.field,
        label,
        before: formatValue(
          change.field,
          change.oldValue,
          format,
          discountIsAmount(log, 'oldValue'),
        ),
        after: formatValue(
          change.field,
          change.newValue,
          format,
          discountIsAmount(log, 'newValue'),
        ),
      },
    ];

  const was = new Map(before ?? []);
  const is = new Map(after ?? []);

  return [...new Set([...was.keys(), ...is.keys()])].map((key) => ({
    key: `${change.field}-${key}`,
    label: `${label} · ${fieldLabel(key)}`,
    before: formatValue(key, was.get(key), format),
    after: formatValue(key, is.get(key), format),
  }));
};

export const changeLines = (log: OrderLog, format: LogFormat): ChangeLine[] =>
  [
    ...fieldChanges(log).flatMap((change) => fieldLines(log, change, format)),
    ...itemLines(log, (amount) => formatMoney(amount, format.currency)),
  ]
    .filter((line) => line.before !== line.after)
    .map((line) => (line.before === '—' ? { ...line, before: undefined } : line));
