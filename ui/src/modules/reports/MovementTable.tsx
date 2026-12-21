import type { InferClientOutputs } from '@orpc/client';
import { ReportTable, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';

export type MovementRow = InferClientOutputs<Client>['reports']['movement'][number];

type Amount = Exclude<keyof MovementRow, 'productId' | 'name' | 'code'>;

export const AMOUNTS = [
  'openingUnits',
  'received',
  'pos',
  'orders',
  'otherOut',
  'transferred',
  'adjusted',
  'closingUnits',
] as const satisfies Amount[];

export const useAmountLabels = (): Record<Amount, string> => {
  const { t } = useTranslation('retail');

  return {
    openingUnits: t('movement-opening', 'Opening'),
    received: t('movement-received', 'Received'),
    pos: t('report-pos', 'POS sales'),
    orders: t('rep-orders', 'Sales rep orders'),
    otherOut: t('report-manual', 'Other issues'),
    transferred: t('movement-transferred', 'Transfers'),
    adjusted: t('movement-adjusted', 'Acts and counts'),
    closingUnits: t('movement-closing', 'Closing'),
  };
};

/** Units to the thousandth, as a count keeps them. */
export const rounded = (value: number) => Math.round(value * 1000) / 1000;

export const totalOf = (rows: MovementRow[], amount: Amount) =>
  rows.reduce((sum, row) => sum + row[amount], 0);

const Amounts = ({ of }: { of: (amount: Amount) => number }) => {
  const { number } = useFormat();

  return AMOUNTS.map((amount) => (
    <ReportTable.Cell key={amount} className="text-right whitespace-nowrap break-normal">
      {number(rounded(of(amount)))}
    </ReportTable.Cell>
  ));
};

const single = (label: string) => (
  <ReportTable.Head rowSpan={2} className="text-center">
    {label}
  </ReportTable.Head>
);

const sub = (label: string) => <ReportTable.Head className="text-right">{label}</ReportTable.Head>;

const MovementHeader = () => {
  const { t } = useTranslation('retail');

  return (
    <ReportTable.Header>
      <ReportTable.Row>
        {single(t('product', 'Product'))}
        {single(t('movement-opening', 'Opening'))}
        {single(t('movement-received', 'Received'))}
        <ReportTable.Head colSpan={3} className="text-center">
          {t('movement-out', 'Out')}
        </ReportTable.Head>
        {single(t('movement-transferred', 'Transfers'))}
        {single(t('movement-adjusted', 'Acts and counts'))}
        {single(t('movement-closing', 'Closing'))}
      </ReportTable.Row>
      <ReportTable.Row>
        {sub(t('pos', 'POS'))}
        {sub(t('movement-rep', 'Sales reps'))}
        {sub(t('movement-other', 'Other'))}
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
