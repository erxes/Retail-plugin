import { ReportTable, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { SalesAmounts, SalesReport, SalesRow } from './useSalesReport.ts';

export const tugrik = (minor: number) => Math.round(minor / 100);

type Amount = Exclude<keyof SalesAmounts, 'count'>;

const amount = (key: Amount, label: string) => ({
  label,
  money: true,
  of: (row: SalesAmounts) => row[key],
});

const average = (row: SalesAmounts) => (row.count > 0 ? Math.round(row.total / row.count) : 0);

export const useSalesColumns = (totals: SalesAmounts | undefined) => {
  const { t } = useTranslation('retail');

  const payments = [
    amount('cashAmount', t('cash', 'Cash')),
    amount('cardAmount', t('card', 'Card')),
    amount('mobileAmount', t('mobile', 'Transfer or QPay')),
    amount('creditAmount', t('credit', 'Credit')),
    amount('voucherAmount', t('voucher', 'Voucher')),
    amount('discount', t('discount', 'Discount')),
    amount('refunded', t('refunded', 'Refunded')),
  ].filter((column) => totals !== undefined && column.of(totals) !== 0);

  return [
    { label: t('orders', 'Orders'), money: false, of: (row: SalesAmounts) => row.count },
    amount('total', t('sales-total', 'Sales')),
    { label: t('average-ticket', 'Average ticket'), money: true, of: average },
    ...payments,
    amount('vat', t('vat', 'VAT')),
  ];
};

export const SalesTable = ({
  heading,
  rows,
  totals,
}: {
  heading: string;
  rows: SalesRow[];
  totals: SalesAmounts;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const columns = useSalesColumns(totals);

  const cells = (row: SalesAmounts) =>
    columns.map((column) => (
      <ReportTable.Cell key={column.label} className="text-right whitespace-nowrap break-normal">
        {number(column.money ? tugrik(column.of(row)) : column.of(row))}
      </ReportTable.Cell>
    ));

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>{heading}</ReportTable.Head>
          {columns.map((column) => (
            <ReportTable.Head key={column.label} className="text-right">
              {column.label}
            </ReportTable.Head>
          ))}
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {rows.map((row) => (
          <ReportTable.Row key={row.key}>
            <ReportTable.Cell className="min-w-32 break-normal wrap-break-word">
              {row.label}
            </ReportTable.Cell>
            {cells(row)}
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
      <ReportTable.Footer>
        <ReportTable.Row>
          <ReportTable.Cell>{t('total', 'Total')}</ReportTable.Cell>
          {cells(totals)}
        </ReportTable.Row>
      </ReportTable.Footer>
    </ReportTable>
  );
};

export const ProductSalesTable = ({ products }: { products: SalesReport['products'] }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>{t('product', 'Product')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('quantity', 'Quantity')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('sales-total', 'Sales')}</ReportTable.Head>
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {products.map((product) => (
          <ReportTable.Row key={product.productId}>
            <ReportTable.Cell className="break-normal wrap-break-word">
              {product.code ? `${product.name} · ${product.code}` : product.name}
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right">{number(product.quantity)}</ReportTable.Cell>
            <ReportTable.Cell className="text-right whitespace-nowrap">
              {number(tugrik(product.amount))}
            </ReportTable.Cell>
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
    </ReportTable>
  );
};
