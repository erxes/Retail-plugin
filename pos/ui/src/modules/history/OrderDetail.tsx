import {
  IconFileAlert,
  IconHistory,
  IconInfoCircle,
  IconPackage,
  IconPrinter,
  IconReceipt,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { orpc } from '@/lib/orpc';
import type { Order, Receipt } from '@/lib/types';
import { usePrintReceipt } from '@/modules/receipt/Receipt';
import { OrderChangeLogs } from './OrderChangeLogs';
import { OrderItems } from './OrderItems';
import { OrderOverview } from './OrderOverview';
import { OrderReceipts } from './OrderReceipts';
import {
  PanelEmpty,
  PanelLoading,
  retryUnlessMissing,
  SidePanelHeader,
  type SidePanelTab,
  SidePanelTabs,
} from '@/modules/records/SidePanel';

const orderTabs = (
  order: Order | undefined,
  receipts: Receipt[],
  isAdmin: boolean,
): SidePanelTab[] => [
  {
    value: 'detail',
    label: 'Дэлгэрэнгүй',
    icon: IconInfoCircle,
    content: order ? <OrderOverview order={order} /> : <PanelLoading />,
  },
  {
    value: 'items',
    label: 'Бараа',
    icon: IconPackage,
    count: order?.items.length,
    content: order ? <OrderItems items={order.items} coupon={order.coupon} /> : <PanelLoading />,
  },
  {
    value: 'receipts',
    label: 'И-баримт',
    icon: IconReceipt,
    count: receipts.length,
    content: <OrderReceipts receipts={receipts} />,
  },
  ...(isAdmin && order
    ? [
        {
          value: 'activity',
          label: 'Түүх',
          icon: IconHistory,
          content: <OrderChangeLogs orderId={order.id} />,
        },
      ]
    : []),
];

export const useOrderDetail = (id: string) =>
  useQuery({
    ...orpc.orders.detail.queryOptions({ input: { id } }),
    retry: retryUnlessMissing,
  });

export const OrderDetail = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const { isAdmin } = useConfig();
  const printReceipt = usePrintReceipt();
  const { data: order, error } = useOrderDetail(id);

  const { data: receipts = [] } = useQuery(
    orpc.receipts.ofOrder.queryOptions({ input: { orderId: id } }),
  );

  if (error)
    return (
      <>
        <SidePanelHeader icon={IconReceipt} title="Захиалга" onClose={onClose} />
        <PanelEmpty icon={IconFileAlert}>{error.message}</PanelEmpty>
      </>
    );

  return (
    <>
      <SidePanelHeader
        icon={IconReceipt}
        title={
          order ? (
            <span className="truncate tabular-nums">{order.number}</span>
          ) : (
            <Skeleton className="h-4 w-32" />
          )
        }
        actions={
          order?.paidAt && (
            <Button
              variant="ghost"
              className="flex-none"
              aria-label="Баримт хэвлэх"
              onClick={() => printReceipt(order.id, 'ebarimt')}
            >
              <IconPrinter />
              Хэвлэх
            </Button>
          )
        }
        onClose={onClose}
      />
      <SidePanelTabs tabs={orderTabs(order, receipts, isAdmin)} />
    </>
  );
};
