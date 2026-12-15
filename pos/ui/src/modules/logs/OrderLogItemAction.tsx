import { IconCopy, IconLayoutSidebarRightExpand, IconReceipt } from '@tabler/icons-react';
import { DropdownMenu, RecordTable, toast } from 'erxes-ui';
import { logReference, type OrderLog } from './orderLogUtils';

const copyReference = async (reference: string) => {
  try {
    await navigator.clipboard.writeText(reference);
    toast({ variant: 'success', description: `${reference} хууллаа` });
  } catch {
    toast({ variant: 'destructive', description: 'Хуулж чадсангүй' });
  }
};

export const OrderLogItemAction = ({
  log,
  onOpen,
  onOpenOrder,
}: {
  log: OrderLog;
  onOpen: (id: string) => void;
  onOpenOrder: (orderId: string) => void;
}) => {
  const reference = logReference(log);
  const orderId = log.action === 'cancel' ? null : log.orderId;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={<RecordTable.MoreButton className="h-full w-full" aria-label="Үйлдэл" />}
      />
      <DropdownMenu.Content align="start">
        <DropdownMenu.Item onClick={() => onOpen(log.id)}>
          <IconLayoutSidebarRightExpand />
          Логийн дэлгэрэнгүй
        </DropdownMenu.Item>
        <DropdownMenu.Item
          disabled={!orderId}
          onClick={() => {
            if (orderId) onOpenOrder(orderId);
          }}
        >
          <IconReceipt />
          Захиалгын дэлгэрэнгүй
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item disabled={!reference} onClick={() => void copyReference(reference)}>
          <IconCopy />
          Дугаар хуулах
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
