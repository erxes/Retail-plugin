import { IconReceipt, IconSelector } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Combobox, Command, Popover, useFormat, useMoney } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';

export const OrderPicker = ({
  id,
  number,
  onPick,
}: {
  id?: string;
  number?: string;
  onPick: (orderId: string) => void;
}) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { date } = useFormat();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const orders = useQuery({
    ...orpc.orders.list.queryOptions({ input: { status: 'delivered', search, limit: 20 } }),
    enabled: open,
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={<Button id={id} type="button" variant="ghost" className="w-full justify-between" />}
      >
        <span className={number ? 'truncate' : 'truncate text-muted-foreground'}>
          {number ?? t('pick-paid-order', 'Pick a paid order')}
        </span>
        <IconSelector />
      </Popover.Trigger>
      <Combobox.Content>
        <Command shouldFilter={false}>
          <Command.Input
            value={search}
            onValueChange={setSearch}
            placeholder={t('order-number', 'Order number')}
          />
          <Command.List>
            <Command.Empty>
              {orders.isPending ? t('loading', 'Loading…') : t('nothing-found', 'Nothing found')}
            </Command.Empty>
            {orders.data?.items.map((order) => (
              <Command.Item
                key={order.id}
                value={order.id}
                onSelect={() => {
                  setOpen(false);
                  onPick(order.id);
                }}
              >
                <IconReceipt />
                <span className="flex-1 truncate">{order.number}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {date(order.paidAt ?? order.createdAt)} · {money(order.total, order.currency)}
                </span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};
