import { IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, Button, Tooltip, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useState } from 'react';
import { orpc } from '@/lib/orpc';
import { configAtom } from '@/store/config.store';
import { cartAtom, cartChangedAtom, activeOrderIdAtom } from '@/store/cart.store';
import { openOrderAtom, setInitialAtom } from '@/store/order.store';
import { ChooseOrder } from './ChooseOrder';

export const useOpenOrder = (onOpened?: () => void) => {
  const queryClient = useQueryClient();
  const changed = useAtomValue(cartChangedAtom);
  const config = useAtomValue(configAtom);
  const openOrder = useSetAtom(openOrderAtom);
  const setInitial = useSetAtom(setInitialAtom);
  const [asking, setAsking] = useState<{ id: string | null; after?: () => void } | null>(null);

  const open = async (id: string | null, after = onOpened) => {
    try {
      if (id)
        openOrder(await queryClient.query(orpc.orders.detail.queryOptions({ input: { id } })));
      else setInitial(config?.pos.allowTypes[0]);

      after?.();
    } catch (error) {
      toast({
        variant: 'destructive',
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const choose = (id: string | null, after?: () => void) =>
    changed ? setAsking({ id, after }) : void open(id, after);

  const dialog = (
    <AlertDialog open={Boolean(asking)} onOpenChange={() => setAsking(null)}>
      <AlertDialog.Content>
        <AlertDialog.Header>
          <AlertDialog.Title>Захиалга солих уу?</AlertDialog.Title>
          <AlertDialog.Description>
            {asking?.id
              ? 'Сагсанд хадгалаагүй өөрчлөлт байна. Орхиод өөр захиалга нээх үү?'
              : 'Сагсанд хадгалаагүй өөрчлөлт байна. Орхиод шинэ захиалга эхлэх үү?'}
          </AlertDialog.Description>
        </AlertDialog.Header>
        <AlertDialog.Footer>
          <AlertDialog.Cancel>Болих</AlertDialog.Cancel>
          <AlertDialog.Action onClick={() => asking && void open(asking.id, asking.after)}>
            {asking?.id ? 'Нээх' : 'Эхлэх'}
          </AlertDialog.Action>
        </AlertDialog.Footer>
      </AlertDialog.Content>
    </AlertDialog>
  );

  return { choose, dialog };
};

const useUnpaidOrders = () =>
  useQuery(orpc.orders.list.queryOptions({ input: { paid: false, perPage: 200 } }));

export const ActiveOrders = () => {
  const activeId = useAtomValue(activeOrderIdAtom);
  const cart = useAtomValue(cartAtom);
  const { choose, dialog } = useOpenOrder();
  const { data } = useUnpaidOrders();

  return (
    <div
      className="flex h-10 min-w-0 flex-auto items-center gap-1 overflow-x-auto overflow-y-hidden scrollbar-hide"
      onWheel={(event) => {
        event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      <Button
        variant="dashed"
        className="flex-none"
        disabled={!activeId && !cart.length}
        onClick={() => choose(null)}
      >
        <IconPlus aria-hidden />
        Шинэ захиалга
      </Button>
      <Tooltip.Provider>
        {(data?.orders ?? []).map((order) => (
          <ChooseOrder
            key={order.id}
            order={order}
            active={order.id === activeId}
            onChoose={() => choose(order.id)}
          />
        ))}
      </Tooltip.Provider>
      {dialog}
    </div>
  );
};
