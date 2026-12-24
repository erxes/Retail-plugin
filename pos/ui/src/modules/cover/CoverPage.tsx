import { IconClockCheck, IconPlus } from '@tabler/icons-react';
import { Button, Filter, PageContainer, Skeleton, ViewBar } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useState } from 'react';
import { TillPageHeader } from '@/modules/header/TillPageHeader';
import { RecordSplit } from '@/modules/records/SidePanel';
import { CoverPrintPanel } from './CoverPrintPanel';
import { CoverPanel, NEW_COVER } from './CoverRecord';
import { COVERS_FILTER_ID, CoversFilterButton, CoversFilterChips } from './CoversFilter';
import { CoverTable } from './CoverTable';
import { useCoverList } from './useCoverList';

export const CoverPage = () => {
  const { covers, paging } = useCoverList();
  const [coverId, setCoverId] = useQueryState('id');
  const [printId, setPrintId] = useState<string | null>(null);

  const open = (id: string) => {
    setPrintId(null);
    void setCoverId(id);
  };

  const print = (id: string) => {
    void setCoverId(null);
    setPrintId(id);
  };

  const panel = coverId ? (
    <CoverPanel key={coverId} id={coverId} onClose={() => void setCoverId(null)} />
  ) : (
    printId && <CoverPrintPanel key={printId} id={printId} onClose={() => setPrintId(null)} />
  );

  const count = paging.isLoading ? (
    <Skeleton className="h-4 w-20" />
  ) : (
    `${covers.length}${paging.hasNextPage ? '+' : ''} хаалт олдлоо`
  );

  return (
    <PageContainer>
      <TillPageHeader items={[{ label: 'Хаалт', icon: IconClockCheck, to: '/cover' }]}>
        <Button aria-label="Хаалт нэмэх" onClick={() => open(NEW_COVER)}>
          <IconPlus />
          <span className="sm:hidden">Нэмэх</span>
          <span className="max-sm:hidden">Хаалт нэмэх</span>
        </Button>
      </TillPageHeader>
      <RecordSplit panel={panel}>
        <Filter id={COVERS_FILTER_ID}>
          <ViewBar allLabel="Бүх хаалт">
            <CoversFilterButton count={count} />
          </ViewBar>
          <CoversFilterChips />
        </Filter>
        <CoverTable covers={covers} paging={paging} onOpen={open} onPrint={print} />
      </RecordSplit>
    </PageContainer>
  );
};
