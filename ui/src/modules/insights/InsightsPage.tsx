import { IconBulb, IconChecks } from '@tabler/icons-react';
import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Spinner } from 'erxes-ui';
import { parseAsString, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { ALL, BranchPicker } from '~/components/BranchPicker.tsx';
import { InsightCard } from './InsightCard.tsx';
import { AbcChart, CoverageChart } from './ProductCharts.tsx';
import { SalesHeatmap, SalesTrend } from './SalesCharts.tsx';
import { type Insight, type InsightCharts, useInsightCharts, useInsights } from './useInsights.ts';

const Alerts = ({ insights, asOf }: { insights: Insight[]; asOf: number }) => {
  const { t } = useTranslation('retail');

  if (insights.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg border bg-background p-4 text-sm text-muted-foreground shadow-xs">
        <IconChecks className="size-4" />
        {t('insights-empty', 'Nothing needs a look now')}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {insights.map((insight) => (
        <InsightCard key={insight.key} insight={insight} asOf={asOf} />
      ))}
    </div>
  );
};

const Charts = ({ charts }: { charts: InsightCharts }) => (
  <>
    <SalesTrend days={charts.days} />
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <SalesHeatmap hours={charts.hours} />
      <AbcChart products={charts.products} classes={charts.classes} />
    </div>
    <CoverageChart coverage={charts.coverage} />
  </>
);

export const InsightsPage = () => {
  const { t } = useTranslation('retail');
  const [branch, setBranch] = useQueryState('branch', parseAsString.withDefault(ALL));
  const branchId = branch === ALL ? undefined : branch;
  const insights = useInsights(branchId);
  const charts = useInsightCharts(branchId);
  const error = insights.error ?? charts.error;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('insights', 'Insights'), icon: IconBulb }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <BranchPicker
            value={branch}
            onChange={(next) => void setBranch(next === ALL ? null : next)}
          />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea>
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 p-4">
          {error && <p className="text-sm text-destructive">{error.message}</p>}
          {insights.data ? (
            <Alerts insights={insights.data} asOf={insights.dataUpdatedAt} />
          ) : (
            !error && <Spinner area="lg" />
          )}
          {charts.data && <Charts charts={charts.data} />}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
