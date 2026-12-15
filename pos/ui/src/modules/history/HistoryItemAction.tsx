import type { Icon } from '@tabler/icons-react';
import {
  IconArrowBackUp,
  IconLayoutSidebarRightExpand,
  IconPrinter,
  IconShoppingCart,
  IconTrash,
} from '@tabler/icons-react';
import { DropdownMenu, RecordTable } from 'erxes-ui';
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router';
import { useConfig } from '@/hooks/useConfig';
import type { OrderRow } from '@/lib/types';
import { useOpenOrder } from '@/modules/orders/ActiveOrders';
import { PrintReceipt } from '@/modules/receipt/Receipt';
import { OrderCancel } from './OrderCancel';
import { useHistoryPanel } from './useHistoryPanel';

type Action = {
  value: string;
  label: string;
  icon: Icon;
  disabled?: boolean;
  destructive?: boolean;
  onSelect: () => void;
};

const useOrderActions = (order: OrderRow) => {
  const navigate = useNavigate();
  const { choose, dialog } = useOpenOrder(() => void navigate('/'));
  const { isAdmin } = useConfig();
  const [, setPanel] = useHistoryPanel();
  const [printing, setPrinting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const paid = Boolean(order.paidAt);

  const actions: Action[] = [
    {
      value: 'detail',
      label: 'Дэлгэрэнгүй',
      icon: IconLayoutSidebarRightExpand,
      onSelect: () => setPanel({ view: 'detail', id: order.id }),
    },
    {
      value: 'active-order',
      label: 'Идэвхтэй захиалга',
      icon: IconShoppingCart,
      disabled: paid,
      onSelect: () => choose(order.id),
    },
    {
      value: 'print-receipt',
      label: 'Баримт хэвлэх',
      icon: IconPrinter,
      disabled: !paid,
      onSelect: () => setPrinting(true),
    },
    {
      value: 'return',
      label: 'Буцаах',
      icon: IconArrowBackUp,
      disabled: !isAdmin || !paid || order.status === 'return',
      onSelect: () => setPanel({ view: 'return', id: order.id }),
    },
    {
      value: 'cancel',
      label: 'Устгах',
      icon: IconTrash,
      disabled: paid,
      destructive: true,
      onSelect: () => setCancelling(true),
    },
  ];

  const dialogs = (
    <>
      {dialog}
      {printing && (
        <PrintReceipt orderId={order.id} kind="ebarimt" onDone={() => setPrinting(false)} />
      )}
      <OrderCancel order={order} open={cancelling} onOpenChange={setCancelling} />
    </>
  );

  return { actions, dialogs };
};

export const HistoryItemAction = ({ order }: { order: OrderRow }) => {
  const { actions, dialogs } = useOrderActions(order);

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={<RecordTable.MoreButton className="h-full w-full" aria-label="Үйлдэл" />}
        />
        <DropdownMenu.Content align="start">
          {actions.map(({ value, label, icon: ActionIcon, disabled, destructive, onSelect }) => (
            <Fragment key={value}>
              {value === 'return' && <DropdownMenu.Separator />}
              <DropdownMenu.Item
                disabled={disabled}
                variant={destructive ? 'destructive' : 'default'}
                onClick={onSelect}
              >
                <ActionIcon />
                {label}
              </DropdownMenu.Item>
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu>
      {dialogs}
    </>
  );
};
