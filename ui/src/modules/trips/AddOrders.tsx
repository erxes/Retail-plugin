import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Checkbox,
  PanelFormLayout,
  PanelSection,
  Spinner,
  useFormat,
  useMoney,
  useRecordPanel,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '~/components/currency.ts';
import { orpc } from '~/orpc.ts';
import { type Trip, useTripsRefresh } from './useTrips.ts';

/**
 * The warehouse's accepted orders on no trip yet, the trip's day first: ticked ones go to the
 * end of its route.
 */
export const AddOrders = ({ trip }: { trip: Trip }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { date } = useFormat();
  const panel = useRecordPanel();
  const refresh = useTripsRefresh();
  const [picked, setPicked] = useState<string[]>([]);

  const waiting = useQuery(
    orpc.orders.list.queryOptions({
      input: { branchId: trip.branchId, status: 'accepted', onTrip: false, limit: 200 },
    }),
  );

  const add = useMutation(
    orpc.trips.addOrders.mutationOptions({
      onSuccess: () => {
        refresh();
        setPicked([]);
        panel?.setTab('detail');
      },
    }),
  );

  const orders = (waiting.data?.items ?? []).toSorted(
    (a, b) => Number(b.deliveryDate === trip.date) - Number(a.deliveryDate === trip.date),
  );

  const toggle = (id: string, on: boolean) =>
    setPicked((now) => (on ? [...now, id] : now.filter((one) => one !== id)));

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate({ id: trip.id, orderIds: picked });
      }}
    >
      <PanelFormLayout
        onCancel={() => setPicked([])}
        saving={add.isPending}
        saveLabel={t('add-to-trip', { count: picked.length, defaultValue: 'Add {{count}}' })}
      >
        <PanelSection title={t('orders-waiting', 'Accepted orders on no trip')}>
          {waiting.isPending && <Spinner />}
          {!waiting.isPending && orders.length === 0 && (
            <p className="py-2 text-xs text-muted-foreground">
              {t('orders-waiting-empty', 'Every accepted order of this warehouse is on a trip.')}
            </p>
          )}
          <ul className="flex flex-col divide-y text-xs">
            {orders.map((order) => (
              <li key={order.id} className="flex items-center gap-3 py-2">
                <Checkbox
                  id={`trip-order-${order.id}`}
                  checked={picked.includes(order.id)}
                  onCheckedChange={(on) => toggle(order.id, on)}
                />
                <label
                  htmlFor={`trip-order-${order.id}`}
                  className="flex min-w-0 flex-1 flex-col gap-0.5"
                >
                  <span className="truncate font-medium">{order.companyName ?? order.number}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {order.number}
                    {order.deliveryDate ? ` · ${date(order.deliveryDate)}` : ''}
                  </span>
                </label>
                <span className="tabular-nums">{money(order.total, CURRENCY)}</span>
              </li>
            ))}
          </ul>
        </PanelSection>
        {add.error && (
          <p role="alert" className="text-xs text-destructive">
            {add.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
