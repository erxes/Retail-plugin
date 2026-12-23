import { IconLayoutDashboard } from '@tabler/icons-react';
import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { BranchPicker, usePagePlace } from '~/components/BranchPicker.tsx';
import { BranchBars, BranchSales, MovesChart } from './Charts.tsx';
import { Figures } from './Figures.tsx';
import { DocumentsTile, LotsTile, ProductsTile } from './Lists.tsx';
import { type Overview, useOverview } from './useRetailSummary.ts';
import { LoadError } from '~/components/LoadError.tsx';

const DashboardGrid = ({
  overview,
  everyBranch,
  asOf,
}: {
  overview: Overview;
  everyBranch: boolean;
  asOf: number;
}) => (
  <div className="@container mx-auto flex w-full max-w-screen-2xl flex-col gap-3 p-4">
    <Figures overview={overview} asOf={asOf} />
    <div className="grid grid-cols-1 gap-3 @4xl:grid-cols-3">
      <div className="@4xl:col-span-2">
        <MovesChart days={overview.days} />
      </div>
      <LotsTile lots={overview.lots} />
      <div className="@4xl:col-span-2">
        <DocumentsTile documents={overview.documents} />
      </div>
      <ProductsTile products={overview.products} />
      {overview.sales && everyBranch && <BranchSales branches={overview.sales.branches} />}
      {everyBranch && <BranchBars branches={overview.branches} />}
    </div>
  </div>
);

export const DashboardPage = () => {
  const { t } = useTranslation('retail');
  const [branchId, setBranchId] = usePagePlace();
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
          <BranchPicker value={branchId} onChange={setBranchId} />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea fitWidth>
        {overview.data ? (
          <DashboardGrid
            overview={overview.data}
            everyBranch={!branchId}
            asOf={overview.dataUpdatedAt}
          />
        ) : overview.error ? (
          <LoadError error={overview.error} className="m-4" />
        ) : (
          <Spinner area="lg" />
        )}
      </ScrollArea>
    </PageContainer>
  );
};
