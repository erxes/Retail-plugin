import { IconHistory, IconShoppingCart } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Skeleton } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { orpc } from '@/lib/orpc';
import { TillPageHeader } from '@/modules/header/TillPageHeader';
import { historyColumns } from './historyColumns';
import { OrderDetail } from './OrderDetail';
import { OrderReturn } from './OrderReturn';
import { OrdersFilter } from './OrdersFilter';
import { useOrdersFilterInput } from './ordersFilterQuery';
import { ListEmpty, PagedTable, uniqueRows } from '@/modules/records/PagedTable';
import { RecordSplit } from '@/modules/records/SidePanel';
import { useHistoryPanel } from './useHistoryPanel';

const PER_PAGE = 30;

const useHistoryOrders = () => {
  const filter = useOrdersFilterInput();

  const query = useInfiniteQuery(
    orpc.orders.list.infiniteOptions({
      input: (page: number) => ({ ...filter, page, perPage: PER_PAGE }),
      initialPageParam: 1,
      getNextPageParam: (last, pages) =>
        pages.length * PER_PAGE < last.total ? pages.length + 1 : undefined,
    }),
  );

  const orders = uniqueRows((query.data?.pages ?? []).map((page) => page.orders));

  return { query, orders, total: query.data?.pages[0]?.total ?? 0 };
};

const HistorySidePanel = () => {
  const { isAdmin } = useConfig();
  const [panel, setPanel] = useHistoryPanel();
  const close = () => setPanel(null);

  if (!panel) return null;

  if (panel.view === 'return' && isAdmin)
    return <OrderReturn key={panel.id} id={panel.id} onClose={close} />;

  return <OrderDetail key={panel.id} id={panel.id} onClose={close} />;
};

export const HistoryPage = () => {
  const { query, orders, total } = useHistoryOrders();
  const [panel] = useHistoryPanel();

  return (
    <>
      <TillPageHeader items={[{ label: 'Захиалгын түүх', icon: IconHistory, to: '/history' }]} />
      <RecordSplit panel={panel && <HistorySidePanel />}>
        <div className="flex h-10 flex-none items-center border-b px-4">
          <OrdersFilter id="orders-history">
            <div className="whitespace-nowrap text-sm text-muted-foreground">
              {query.isLoading ? <Skeleton className="h-4 w-20" /> : `${total} захиалга олдлоо`}
            </div>
          </OrdersFilter>
        </div>
        <PagedTable
          tableId="pos_orders_history"
          columns={historyColumns}
          rows={orders}
          paging={query}
          stickyColumns={['more', 'number']}
          empty={
            <ListEmpty
              icon={IconShoppingCart}
              title="Захиалга олдсонгүй"
              description="Шүүлтүүрээ өөрчлөөд дахин хайна уу"
            />
          }
        />
      </RecordSplit>
    </>
  );
};
