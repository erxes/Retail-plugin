import type { InferClientOutputs } from '@orpc/client';
import { ReportTable, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';

export type MovementRow = InferClientOutputs<Client>['reports']['movement'][number];

type Amount = Exclude<keyof MovementRow, 'productId' | 'name' | 'code'>;

export const AMOUNTS = [
  'openingUnits',
  'openingValue',
  'received',
  'receivedValue',
  'pos',
  'orders',
  'otherOut',
  'outValue',
  'transferred',
  'transferredValue',
  'adjusted',
  'adjustedValue',
  'closingUnits',
  'closingValue',
] as const satisfies Amount[];

export const useAmountLabels = (): Record<Amount, string> => {
  const { t } = useTranslation('retail');

  return {
    openingUnits: t('movement-opening', 'Opening'),
    openingValue: t('movement-opening-value', 'Opening value'),
    received: t('movement-received', 'Received'),
    receivedValue: t('movement-received-value', 'Received value'),
    pos: t('report-pos', 'POS sales'),
    orders: t('rep-orders', 'Sales rep orders'),
    otherOut: t('report-manual', 'Other issues'),
    outValue: t('movement-out-value', 'Out value'),
    transferred: t('movement-transferred', 'Transfers'),
    transferredValue: t('movement-transferred-value', 'Transfers value'),
    adjusted: t('movement-adjusted', 'Acts and counts'),
    adjustedValue: t('movement-adjusted-value', 'Acts and counts value'),
    closingUnits: t('movement-closing', 'Closing'),
    closingValue: t('movement-closing-value', 'Closing value'),
  };
};

const isValue = (amount: Amount) => amount.endsWith('Value');

export const rounded = (amount: Amount, value: number) =>
  isValue(amount) ? Math.round(value * 100) / 100 : Math.round(value * 1000) / 1000;

export const totalOf = (rows: MovementRow[], amount: Amount) =>
  rows.reduce((sum, row) => sum + row[amount], 0);

const Amounts = ({ of }: { of: (amount: Amount) => number }) => {
  const { number } = useFormat();

  return AMOUNTS.map((amount) => (
    <ReportTable.Cell key={amount} className="text-right whitespace-nowrap break-normal">
      {number(rounded(amount, of(amount)))}
    </ReportTable.Cell>
  ));
};

const single = (label: string) => (
  <ReportTable.Head rowSpan={2} className="text-center">
    {label}
  </ReportTable.Head>
);

const group = (label: string, span: number) => (
  <ReportTable.Head colSpan={span} className="text-center">
    {label}
  </ReportTable.Head>
);

const sub = (label: string) => <ReportTable.Head className="text-right">{label}</ReportTable.Head>;

const MovementHeader = () => {
  const { t } = useTranslation('retail');
  const units = t('movement-units', 'Units');
  const value = t('movement-value', 'Value');

  return (
    <ReportTable.Header>
      <ReportTable.Row>
        {single(t('product', 'Product'))}
        {group(t('movement-opening', 'Opening'), 2)}
        {group(t('movement-received', 'Received'), 2)}
        {group(t('movement-out', 'Out'), 4)}
        {group(t('movement-transferred', 'Transfers'), 2)}
        {group(t('movement-adjusted', 'Acts and counts'), 2)}
        {group(t('movement-closing', 'Closing'), 2)}
      </ReportTable.Row>
      <ReportTable.Row>
        {sub(units)}
        {sub(value)}
        {sub(units)}
        {sub(value)}
        {sub(t('pos', 'POS'))}
        {sub(t('movement-rep', 'Sales reps'))}
        {sub(t('movement-other', 'Other'))}
        {sub(value)}
        {sub(units)}
        {sub(value)}
        {sub(units)}
        {sub(value)}
        {sub(units)}
        {sub(value)}
      </ReportTable.Row>
    </ReportTable.Header>
  );
};

export const MovementTable = ({ rows }: { rows: MovementRow[] }) => {
  const { t } = useTranslation('retail');

  return (
    <ReportTable>
      <MovementHeader />
      <ReportTable.Body>
        {rows.map((row) => (
          <ReportTable.Row key={row.productId}>
            <ReportTable.Cell className="min-w-32 break-normal wrap-break-word">
              {row.code ? `${row.name} · ${row.code}` : row.name}
            </ReportTable.Cell>
            <Amounts of={(amount) => row[amount]} />
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
      <ReportTable.Footer>
        <ReportTable.Row>
          <ReportTable.Cell>{t('total', 'Total')}</ReportTable.Cell>
          <Amounts of={(amount) => totalOf(rows, amount)} />
        </ReportTable.Row>
      </ReportTable.Footer>
    </ReportTable>
  );
};
