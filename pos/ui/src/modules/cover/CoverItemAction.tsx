import {
  type Icon,
  IconCloudUpload,
  IconPencil,
  IconPrinter,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Combobox, Command, Popover, RecordTable, toast, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { orpc } from '@/lib/orpc';
import type { Cover } from '@/lib/types';
import { onError } from '@/lib/onError';

/** Takes a cash-up off, once the cashier says yes. */
const useRemove = (cover: Cover) => {
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.covers.remove.mutationOptions({
      onSuccess: async () => {
        toast({ variant: 'success', description: 'Хаалт устлаа' });
        await queryClient.invalidateQueries({ queryKey: orpc.covers.key() });
      },
      onError: ({ message }) => onError(message),
    }),
  );

  return () =>
    void confirm({
      message: 'Хаалтыг устгах уу?',
      options: {
        description: 'Энэ үйлдлийг буцаах боломжгүй. Хаалт бүрмөсөн устгагдана.',
        okLabel: 'Устгах',
        cancelLabel: 'Болих',
        variants: { ok: 'destructive' },
      },
    }).then(() => remove.mutate({ id: cover.id }));
};

type Action = 'print' | 'edit' | 'resend' | 'delete';

const ActionList = ({
  cover,
  resending,
  onAction,
}: {
  cover: Cover;
  resending: boolean;
  onAction: (action: Action) => void;
}) => {
  const confirmed = cover.status === 'confirm';

  const items: { action: Action; icon: Icon; label: string; disabled: boolean }[] = [
    { action: 'print', icon: IconPrinter, label: 'Хэвлэх', disabled: !confirmed },
    { action: 'edit', icon: IconPencil, label: 'Үргэлжлүүлэх, дуусгах', disabled: confirmed },
    {
      action: 'resend',
      icon: IconCloudUpload,
      label: 'erxes рүү дахин илгээх',
      disabled: !confirmed || cover.syncState === 'synced' || resending,
    },
  ];

  return (
    <Command.List>
      {items.map((item) => (
        <Command.Item
          key={item.action}
          value={item.action}
          disabled={item.disabled}
          onSelect={() => onAction(item.action)}
        >
          <item.icon />
          {item.label}
        </Command.Item>
      ))}
      <Command.Separator />
      <Command.Item
        value="delete"
        variant="destructive"
        disabled={confirmed}
        onSelect={() => onAction('delete')}
      >
        <IconTrash />
        Устгах
      </Command.Item>
    </Command.List>
  );
};

export const CoverItemAction = ({
  cover,
  onOpen,
  onPrint,
}: {
  cover: Cover;
  onOpen: (id: string) => void;
  onPrint: (id: string) => void;
}) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useRemove(cover);

  const resend = useMutation(
    orpc.sync.now.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.covers.key() });

        const after = await queryClient.query(
          orpc.covers.detail.queryOptions({ input: { id: cover.id } }),
        );

        if (after.syncState === 'synced')
          toast({ variant: 'success', description: 'Хаалт erxes рүү илгээгдлээ' });
        else onError(after.syncError ?? 'Хаалт erxes рүү илгээгдсэнгүй, дараа дахин оролдоно уу');
      },
      onError: ({ message }) => onError(message),
    }),
  );

  const onAction = (action: Action) => {
    setOpen(false);

    if (action === 'print') onPrint(cover.id);
    else if (action === 'edit') onOpen(cover.id);
    else if (action === 'resend') resend.mutate({});
    else remove();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<RecordTable.MoreButton className="h-full w-full" />} />
      <Combobox.Content aria-label="Хаалтын үйлдэл">
        <Command shouldFilter={false}>
          <ActionList cover={cover} resending={resend.isPending} onAction={onAction} />
        </Command>
      </Combobox.Content>
    </Popover>
  );
};
