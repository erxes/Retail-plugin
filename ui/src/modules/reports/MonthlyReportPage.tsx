import { unitQueries } from '@erxes/core-contract/client';
import { IconCalendarMonth, IconReport } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  PageContainer,
  PageHeader,
  ReportPageContainer,
  Select,
  Spinner,
  useUnits,
  localTimeZone,
} from 'erxes-ui';
import { parseAsString, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { ALL, BranchPicker } from '~/components/BranchPicker.tsx';
import { orpc } from '~/orpc.ts';
import {
  Kpis,
  type MonthlyReport,
  percent,
  ProductsTable,
  Section,
  SourcesTable,
  WeeksChart,
  ZonesTable,
} from './ReportSections.tsx';

const MONTHS = 12;

const recentMonths = () => {
  const today = new Date();

  return Array.from({ length: MONTHS }, (_, index) =>
    new Date(Date.UTC(today.getFullYear(), today.getMonth() - index, 1)).toISOString().slice(0, 7),
  );
};

const useMonthText = () => {
  const { t } = useTranslation('retail');

  return (month: string) =>
    t('month-of-year', {
      year: month.slice(0, 4),
      month: Number(month.slice(5)),
      defaultValue: '{{month}}/{{year}}',
    });
};

const MonthPicker = ({ value, onChange }: { value: string; onChange: (next: string) => void }) => {
  const { t } = useTranslation('retail');
  const monthText = useMonthText();

  return (
    <Select value={value} onValueChange={(next) => typeof next === 'string' && onChange(next)}>
      <Select.Trigger className="h-7 w-48" aria-label={t('month', 'Month')}>
        <IconCalendarMonth className="size-4 text-muted-foreground" />
        <Select.Value>{monthText(value)}</Select.Value>
      </Select.Trigger>
      <Select.Content>
        {recentMonths().map((month) => (
          <Select.Item key={month} value={month}>
            {monthText(month)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const ReportSheet = ({ report, branchName }: { report: MonthlyReport; branchName: string }) => {
  const { t } = useTranslation('retail');
  const monthText = useMonthText();

  return (
    <div className="flex flex-col gap-5 p-6 print:p-0">
      <header className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
        <div>
          <h2 className="text-lg font-bold">{t('monthly-report', 'Monthly report')}</h2>
          <p className="text-xs text-muted-foreground">{branchName}</p>
        </div>
        <p className="text-sm font-medium">{monthText(report.month)}</p>
      </header>
      <Kpis report={report} />
      <Section title={t('report-weeks', 'Goods out by week, last 12 weeks (at cost)')}>
        <WeeksChart weeks={report.weeks} />
      </Section>
      <div className="grid grid-cols-1 gap-5">
        <Section title={t('report-sources', 'Where the goods went')}>
          <SourcesTable issued={report.issued} />
        </Section>
        <Section title={t('report-top', 'Top 5 products out')}>
          <ProductsTable products={report.products} />
        </Section>
      </div>
      {report.stores && (
        <Section title={t('report-b2b', 'B2B stores by zone')}>
          <p className="text-xs text-muted-foreground">
            {t('report-b2b-note', {
              applied: report.stores.applied,
              approved: report.stores.approved,
              pending: report.stores.pending,
              active: report.stores.active,
              defaultValue:
                '{{applied}} applied and {{approved}} approved this month; {{pending}} waiting, {{active}} active in all',
            })}
          </p>
          <ZonesTable zones={report.zones} />
          <p className="text-xs text-muted-foreground">
            {t('report-zones-share', {
              share: percent(
                report.zones.reduce((sum, zone) => sum + zone.storesActive, 0),
                report.zones.reduce((sum, zone) => sum + zone.storesTotal, 0),
              ),
              defaultValue: '{{share}} of zoned stores active',
            })}
          </p>
        </Section>
      )}
    </div>
  );
};

export const MonthlyReportPage = () => {
  const { t } = useTranslation('retail');

  const [month, setMonth] = useQueryState(
    'month',
    parseAsString.withDefault(recentMonths()[0] ?? ''),
  );

  const [branch, setBranch] = useQueryState('branch', parseAsString.withDefault(ALL));
  const branchId = branch === ALL ? undefined : branch;
  const { units } = useUnits(unitQueries, 'branch');

  const report = useQuery(
    orpc.reports.monthly.queryOptions({
      input: { month, branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );

  const branchName =
    units.find((unit) => unit.id === branchId)?.name ?? t('all-branches', 'All branches');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('monthly-report', 'Monthly report'), icon: IconReport }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <MonthPicker value={month} onChange={(next) => void setMonth(next)} />
          <BranchPicker
            value={branch}
            onChange={(next) => void setBranch(next === ALL ? null : next)}
          />
        </PageHeader.End>
      </PageHeader>
      <ReportPageContainer>
        <div data-retail-monthly-report>
          {report.isPending && <Spinner area="lg" />}
          {report.isError && (
            <p role="alert" className="p-6 text-sm text-destructive">
              {report.error.message}
            </p>
          )}
          {report.data && <ReportSheet report={report.data} branchName={branchName} />}
        </div>
      </ReportPageContainer>
    </PageContainer>
  );
};
