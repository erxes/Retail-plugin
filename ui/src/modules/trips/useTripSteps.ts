import { useMutation } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { type FailReason, TRIP_TYPE, useTripsRefresh } from './useTrips.ts';

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useTripSteps = () => {
  const { t } = useTranslation('retail');
  const { ask, askDelete } = useAsk();
  const { dismiss } = useOpenRecord();
  const refresh = useTripsRefresh();
  const moved = { onSuccess: refresh, onError };

  const load = useMutation(orpc.trips.load.mutationOptions(moved));
  const finish = useMutation(orpc.trips.finish.mutationOptions(moved));
  const removeOrder = useMutation(orpc.trips.removeOrder.mutationOptions(moved));
  const moveStop = useMutation(orpc.trips.moveStop.mutationOptions(moved));
  const fail = useMutation(orpc.trips.fail.mutationOptions(moved));
  const takeBack = useMutation(orpc.trips.takeBack.mutationOptions(moved));
  const handOver = useMutation(orpc.trips.deliver.mutationOptions(moved));

  const remove = useMutation(
    orpc.trips.remove.mutationOptions({
      onSuccess: ({ id }) => {
        dismiss({ contentType: TRIP_TYPE, contentId: id });
        refresh();
      },
      onError,
    }),
  );

  return {
    load: (id: string) =>
      ask(
        {
          message: t(
            'trip-load-confirm',
            'Load this trip? Every order on it ships: it leaves stock and is billed.',
          ),
          act: t('load-trip', 'Load'),
        },
        () => load.mutate({ id }),
      ),
    finish: (id: string) => finish.mutate({ id }),
    remove: (id: string) =>
      askDelete(t('trip-delete-confirm', 'Delete this trip? Its orders come off it.'), () =>
        remove.mutate({ id }),
      ),
    removeOrder: (id: string, orderId: string) => removeOrder.mutate({ id, orderId }),
    moveStop: (id: string, stopId: string, position: number) =>
      moveStop.mutate({ id, stopId, position }),
    fail: (id: string, stopId: string, reason: FailReason) =>
      ask(
        {
          message: t(
            'trip-fail-confirm',
            'Say this stop could not be delivered? The goods stay with the driver until handed on or taken back.',
          ),
          act: t('not-delivered', 'Not delivered'),
        },
        () => fail.mutate({ id, stopId, reason }),
      ),
    takeBack: (id: string, stopId: string) => takeBack.mutate({ id, stopId }),
    /** A transfer's stop: handed over whole and unpaid; its destination receives it. */
    handOver: (id: string, stopId: string) => handOver.mutate({ id, stopId }),
    pending:
      load.isPending ||
      finish.isPending ||
      remove.isPending ||
      removeOrder.isPending ||
      moveStop.isPending ||
      fail.isPending ||
      takeBack.isPending ||
      handOver.isPending,
  };
};
