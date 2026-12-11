import { IconLayoutDashboard } from '@tabler/icons-react';
import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Spinner } from 'erxes-ui';
import { parseAsString, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { ALL, BranchPicker } from '~/components/BranchPicker.tsx';
import { BranchBars, BranchSales, MovesChart } from './Charts.tsx';
import { Figures } from './Figures.tsx';
import { AwaitedTile, DocumentsTile, LotsTile, ProductsTile, ReorderTile } from './Lists.tsx';
import { type Overview, useOverview } from './useRetailSummary.ts';

const DashboardGrid = ({
  overview,
  everyBranch,
  asOf,
}: {
  overview: Overview;
  everyBranch: boolean;
  asOf: number;
}) => (
  <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 p-4">
    <Figures overview={overview} asOf={asOf} />
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      {overview.sales && everyBranch && <BranchSales branches={overview.sales.branches} />}
      <ReorderTile reorder={overview.reorder} />
      <LotsTile lots={overview.lots} />
      <div className="lg:col-span-2">
        <MovesChart days={overview.days} />
      </div>
      {overview.purchases && <AwaitedTile purchases={overview.purchases} />}
      <div className="lg:col-span-2">
        <DocumentsTile documents={overview.documents} />
      </div>
      <ProductsTile products={overview.products} />
      {everyBranch && <BranchBars branches={overview.branches} />}
    </div>
  </div>
);

export const DashboardPage = () => {
  const { t } = useTranslation('retail');
  const [branch, setBranch] = useQueryState('branch', parseAsString.withDefault(ALL));
  const branchId = branch === ALL ? undefined : branch;
  const overview = useOverview(branchId);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('dashboard', 'Dashboard'), icon: IconLayoutDashboard }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <BranchPicker
            value={branch}
            onChange={(next) => void setBranch(next === ALL ? null : next)}
          />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea>
        {overview.data ? (
          <DashboardGrid
            overview={overview.data}
            everyBranch={!branchId}
            asOf={overview.dataUpdatedAt}
          />
        ) : overview.error ? (
          <p className="m-4 text-sm text-destructive">{overview.error.message}</p>
        ) : (
          <Spinner area="lg" />
        )}
      </ScrollArea>
    </PageContainer>
  );
};
