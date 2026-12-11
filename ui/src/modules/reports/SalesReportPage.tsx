import { IconChartLine } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  PageContainer,
  PageHeader,
  ReportPageContainer,
  Spinner,
  useMoney,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { downloadCsv } from '~/components/csv.ts';
import { ReportPeriodPickers, useReportPeriod } from './ReportPeriod.tsx';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Kpi, percent, Section } from './ReportSections.tsx';
import { ProductSalesTable, SalesTable, tugrik, useSalesColumns } from './SalesTables.tsx';
import {
  type SalesAmounts,
  type SalesReport,
  type SalesRow,
  TOP_PRODUCTS,
  useSalesReport,
} from './useSalesReport.ts';

const Kpis = ({ totals }: { totals: SalesAmounts }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const other = totals.total - totals.cashAmount;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
      <Kpi
        label={t('sales-total', 'Sales')}
        value={money(totals.total, CURRENCY)}
        note={t('report-orders', { count: totals.count, defaultValue: '{{count}} orders' })}
      />
      <Kpi
        label={t('average-ticket', 'Average ticket')}
        value={money(totals.count > 0 ? Math.round(totals.total / totals.count) : 0, CURRENCY)}
        note={t('average-ticket-note', 'Sales divided by orders')}
      />
      <Kpi
        label={t('cash', 'Cash')}
        value={money(totals.cashAmount, CURRENCY)}
        note={t('share-of-sales', {
          share: percent(totals.cashAmount, totals.total),
          defaultValue: '{{share}} of sales',
        })}
      />
      <Kpi
        label={t('card-and-other', 'Card and other')}
        value={money(other, CURRENCY)}
        note={t('share-of-sales', {
          share: percent(other, totals.total),
          defaultValue: '{{share}} of sales',
        })}
      />
    </div>
  );
};

const useDownload = (from: string, to: string, report: SalesReport) => {
  const { t } = useTranslation('retail');
  const columns = useSalesColumns(report.totals);

  return () =>
    downloadCsv(`sales-${from}-${to}.csv`, [
      ...(
        [
          [t('day', 'Day'), report.days],
          [t('branch', 'Branch'), report.branches],
          [t('cashier', 'Cashier'), report.cashiers],
        ] as const
      ).flatMap(([heading, rows]) => [
        [heading, ...columns.map((column) => column.label)],
        ...rows.map((row) => [
          row.label,
          ...columns.map((column) => (column.money ? tugrik(column.of(row)) : column.of(row))),
        ]),
        [],
      ]),
      [
        t('product', 'Product'),
        t('code', 'Code'),
        t('quantity', 'Quantity'),
        t('sales-total', 'Sales'),
      ],
      ...report.products.map((product) => [
        product.name,
        product.code,
        product.quantity,
        tugrik(product.amount),
      ]),
    ]);
};

const Sections = ({ report, totals }: { report: SalesReport; totals: SalesAmounts }) => {
  const { t } = useTranslation('retail');

  const table = (title: string, heading: string, rows: SalesRow[]) =>
    rows.length > 0 && (
      <Section title={title}>
        <SalesTable heading={heading} rows={rows} totals={totals} />
      </Section>
    );

  return (
    <>
      {table(t('sales-by-day', 'Sales by day'), t('day', 'Day'), report.days)}
      {table(t('sales-by-branch', 'Sales by branch'), t('branch', 'Branch'), report.branches)}
      {table(t('sales-by-cashier', 'Sales by cashier'), t('cashier', 'Cashier'), report.cashiers)}
      {report.products.length > 0 && (
        <Section
          title={t('top-sellers', {
            count: TOP_PRODUCTS,
            defaultValue: 'Top {{count}} products',
          })}
        >
          <ProductSalesTable products={report.products} />
        </Section>
      )}
    </>
  );
};

export const SalesReportPage = () => {
  const { t } = useTranslation('retail');
  const { from, to, branchId } = useReportPeriod();
  const report = useSalesReport(from, to, branchId);
  const download = useDownload(from, to, report);
  const { report: query, totals } = report;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('sales-report', 'Sales'), icon: IconChartLine }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <ReportPeriodPickers />
        </PageHeader.End>
      </PageHeader>
      <ReportPageContainer onExport={totals?.count ? download : undefined}>
        <div className="flex flex-col gap-6 p-6 print:p-0">
          <header className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-lg font-bold">{t('sales-report', 'Sales')}</h2>
              <p className="text-xs text-muted-foreground">
                {t('amounts-in-mnt', 'Amounts in MNT')}
              </p>
            </div>
            <p className="text-sm font-medium tabular-nums">
              {from} — {to}
            </p>
          </header>
          {query.isPending && <Spinner area="lg" />}
          {query.isError && (
            <p role="alert" className="text-sm text-destructive">
              {query.error.message}
            </p>
          )}
          {totals?.count === 0 && (
            <p className="text-sm text-muted-foreground">
              {t('sales-empty', 'Nothing was sold in this period.')}
            </p>
          )}
          {totals && totals.count > 0 && (
            <>
              <Kpis totals={totals} />
              <Sections report={report} totals={totals} />
            </>
          )}
        </div>
      </ReportPageContainer>
    </PageContainer>
  );
};
