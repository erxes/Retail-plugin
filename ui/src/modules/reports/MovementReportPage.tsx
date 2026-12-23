import { unitQueries } from '@erxes/core-contract/client';
import { IconTransfer } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  PageContainer,
  PageHeader,
  ReportPageContainer,
  Spinner,
  useUnits,
  localTimeZone,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { downloadCsv } from '~/components/csv.ts';
import { useGoneProduct } from '~/components/products.tsx';
import { ReportPeriodPickers, useReportPeriod } from './ReportPeriod.tsx';
import { orpc } from '~/orpc.ts';
import {
  AMOUNTS,
  type MovementRow,
  MovementTable,
  rounded,
  totalOf,
  useAmountLabels,
} from './MovementTable.tsx';
import { LoadError } from '~/components/LoadError.tsx';

const useMovement = (from: string, to: string, branchId: string | undefined) => {
  const report = useQuery(
    orpc.reports.movement.queryOptions({
      input: { from, to, branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );

  const gone = useGoneProduct();

  const rows: MovementRow[] = (report.data ?? [])
    .map((row) => ({ ...row, name: row.name || gone }))
    .toSorted((a, b) => a.name.localeCompare(b.name));

  return { report, rows };
};

const useDownload = (from: string, to: string) => {
  const { t } = useTranslation('retail');
  const labels = useAmountLabels();

  return (rows: MovementRow[]) =>
    downloadCsv(`stock-movement-${from}-${to}.csv`, [
      [t('product', 'Product'), t('code', 'Code'), ...AMOUNTS.map((amount) => labels[amount])],
      ...rows.map((row) => [row.name, row.code, ...AMOUNTS.map((amount) => rounded(row[amount]))]),
      [t('total', 'Total'), '', ...AMOUNTS.map((amount) => rounded(totalOf(rows, amount)))],
    ]);
};

export const MovementReportPage = () => {
  const { t } = useTranslation('retail');
  const { from, to, branchId } = useReportPeriod();
  const { units } = useUnits(unitQueries, 'branch');
  const { report, rows } = useMovement(from, to, branchId);
  const download = useDownload(from, to);

  const branchName =
    units.find((unit) => unit.id === branchId)?.name ?? t('all-branches', 'All branches');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('movement-report', 'Stock movement'), icon: IconTransfer }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <ReportPeriodPickers />
        </PageHeader.End>
      </PageHeader>
      <ReportPageContainer onExport={rows.length > 0 ? () => download(rows) : undefined}>
        <div className="flex flex-col gap-4 p-6 print:p-0">
          <header className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-lg font-bold">{t('movement-report', 'Stock movement')}</h2>
              <p className="text-xs text-muted-foreground">
                {branchName} · {t('amounts-in-units', 'In units')}
              </p>
            </div>
            <p className="text-sm font-medium tabular-nums">
              {from} — {to}
            </p>
          </header>
          {report.isPending && <Spinner area="lg" />}
          {report.isError && <LoadError error={report.error} />}
          {report.isSuccess && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t('movement-empty', 'No stock moved in this period.')}
            </p>
          )}
          {rows.length > 0 && <MovementTable rows={rows} />}
        </div>
      </ReportPageContainer>
    </PageContainer>
  );
};
