import { IconHistory, IconLock, IconRefresh } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Empty, Skeleton, toast } from 'erxes-ui';
import { parseAsString, useQueryState } from 'nuqs';
import { useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { orpc } from '@/lib/orpc';
import { TillPageHeader } from '@/modules/header/TillPageHeader';
import { OrderDetail } from '@/modules/history/OrderDetail';
import { uniqueRows } from '@/modules/records/PagedTable';
import { RecordSplit } from '@/modules/records/SidePanel';
import { OrderLogPanel } from './OrderLogPanel';
import { OrderLogsFilter } from './OrderLogsFilter';
import { OrderLogsTable } from './OrderLogsTable';
import type { OrderLog } from './orderLogUtils';
import { useOrderLogsVariables } from './useOrderLogsVariables';
import { useUserLabel } from './useUserLabel';

const PER_PAGE = 50;

const useOrderLogs = () => {
  const variables = useOrderLogsVariables();

  const query = useInfiniteQuery(
    orpc.logs.list.infiniteOptions({
      input: (page: number) => ({ ...variables, page, perPage: PER_PAGE }),
      initialPageParam: 1,
      getNextPageParam: (last, pages) =>
        pages.length * PER_PAGE < last.total ? pages.length + 1 : undefined,
      refetchInterval: 10_000,
    }),
  );

  const logs: OrderLog[] = uniqueRows((query.data?.pages ?? []).map((page) => page.logs));

  return { query, logs, total: query.data?.pages[0]?.total ?? 0 };
};

const RefreshButton = ({
  refetch,
}: {
  refetch: ReturnType<typeof useOrderLogs>['query']['refetch'];
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);

    try {
      const result = await refetch();

      if (result.error) {
        toast({ variant: 'destructive', description: result.error.message });

        return;
      }

      toast({
        variant: 'success',
        title: 'Лог шинэчлэгдлээ',
        description: `${result.data?.pages[0]?.total ?? 0} лог`,
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto flex-none"
      disabled={refreshing}
      onClick={() => void refresh()}
    >
      <IconRefresh className={refreshing ? 'animate-spin' : undefined} aria-hidden />
      Шинэчлэх
    </Button>
  );
};

const OrderLogsList = () => {
  const [logId, setLogId] = useQueryState('log', parseAsString);
  const [orderId, setOrderId] = useState<string | null>(null);
  const userLabel = useUserLabel();
  const { query, logs, total } = useOrderLogs();
  const openLog = logs.find((log) => log.id === logId);

  const panel = orderId ? (
    <OrderDetail key={orderId} id={orderId} onClose={() => setOrderId(null)} />
  ) : (
    openLog && <OrderLogPanel key={openLog.id} log={openLog} onClose={() => void setLogId(null)} />
  );

  return (
    <RecordSplit panel={panel}>
      <div className="flex h-10 flex-none items-center gap-3 border-b px-4">
        <OrderLogsFilter>
          <div className="whitespace-nowrap text-sm text-muted-foreground">
            {query.isLoading ? <Skeleton className="h-4 w-20" /> : `${total} лог`}
          </div>
        </OrderLogsFilter>
        <RefreshButton refetch={query.refetch} />
      </div>
      <OrderLogsTable
        logs={logs}
        paging={query}
        error={query.error?.message}
        onOpen={(id) => {
          setOrderId(null);
          void setLogId(id);
        }}
        onOpenOrder={setOrderId}
        userLabel={userLabel}
      />
    </RecordSplit>
  );
};

export const OrderLogsPage = () => {
  const { isAdmin } = useConfig();

  return (
    <>
      <TillPageHeader
        items={[{ label: 'Өөрчлөлтийн лог', icon: IconHistory, to: '/order-logs' }]}
      />
      {isAdmin ? (
        <OrderLogsList />
      ) : (
        <Empty>
          <Empty.Header>
            <Empty.Media variant="icon">
              <IconLock />
            </Empty.Media>
            <Empty.Title>Хандах эрхгүй</Empty.Title>
            <Empty.Description>
              Өөрчлөлтийн логийг зөвхөн админ эрхтэй хэрэглэгч харна.
            </Empty.Description>
          </Empty.Header>
        </Empty>
      )}
    </>
  );
};
