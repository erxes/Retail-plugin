import { IconArrowBackUp, IconFileAlert } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/lib/orpc';
import type { Order } from '@/lib/types';
import { shortNumber } from '@/lib/utils';
import { PanelEmpty, PanelLoading, SidePanelHeader } from '@/modules/records/SidePanel';
import { useOrderDetail } from './OrderDetail';
import { ReturnForm } from './ReturnForm';

const refusal = (order: Order) => {
  if (!order.paidAt) return 'Төлөгдөөгүй захиалгыг буцаах боломжгүй';

  if (order.status === 'return') return 'Захиалга буцаагдсан байна';

  return undefined;
};

const ReturnBody = ({ order, onDone }: { order: Order; onDone: () => void }) => {
  // Kept no longer than the panel is open: the next return may come from another cashier's cash.
  const giver = useQuery({ ...orpc.orders.likelyGiver.queryOptions(), gcTime: 0 });
  const why = refusal(order) ?? giver.error?.message;

  if (why) return <PanelEmpty icon={IconFileAlert}>{why}</PanelEmpty>;

  if (!giver.data) return <PanelLoading />;

  return <ReturnForm key={order.id} order={order} giver={giver.data.userId} onDone={onDone} />;
};

export const OrderReturn = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const { data: order, error } = useOrderDetail(id);

  const body = () => {
    if (error) return <PanelEmpty icon={IconFileAlert}>{error.message}</PanelEmpty>;

    if (!order) return <PanelLoading />;

    return <ReturnBody order={order} onDone={onClose} />;
  };

  return (
    <>
      <SidePanelHeader
        icon={IconArrowBackUp}
        title={
          <>
            Буцаалт хийх
            <span className="truncate text-xs font-normal tabular-nums text-muted-foreground">
              {order && shortNumber(order.number)}
            </span>
          </>
        }
        onClose={onClose}
      />
      {body()}
    </>
  );
};
