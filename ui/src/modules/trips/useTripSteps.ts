import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { TRIP_TYPE, useTripsRefresh } from './useTrips.ts';

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useTripSteps = () => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();
  const refresh = useTripsRefresh();
  const moved = { onSuccess: refresh, onError };

  const load = useMutation(orpc.trips.load.mutationOptions(moved));
  const finish = useMutation(orpc.trips.finish.mutationOptions(moved));
  const removeOrder = useMutation(orpc.trips.removeOrder.mutationOptions(moved));
  const moveStop = useMutation(orpc.trips.moveStop.mutationOptions(moved));

  const remove = useMutation(
    orpc.trips.remove.mutationOptions({
      onSuccess: ({ id }) => {
        dismiss({ contentType: TRIP_TYPE, contentId: id });
        refresh();
      },
      onError,
    }),
  );

  const asking = (message: string, run: () => void) => void confirm({ message }).then(run);

  return {
    load: (id: string) =>
      asking(
        t(
          'trip-load-confirm',
          'Load this trip? Every order on it ships: it leaves stock and is billed.',
        ),
        () => load.mutate({ id }),
      ),
    finish: (id: string) => finish.mutate({ id }),
    remove: (id: string) =>
      asking(t('trip-delete-confirm', 'Delete this trip? Its orders come off it.'), () =>
        remove.mutate({ id }),
      ),
    removeOrder: (id: string, orderId: string) => removeOrder.mutate({ id, orderId }),
    moveStop: (id: string, stopId: string, position: number) =>
      moveStop.mutate({ id, stopId, position }),
    pending:
      load.isPending ||
      finish.isPending ||
      remove.isPending ||
      removeOrder.isPending ||
      moveStop.isPending,
  };
};
