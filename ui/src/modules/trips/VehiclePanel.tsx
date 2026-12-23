import { useMutation } from '@tanstack/react-query';
import {
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  toast,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { useVehicle, useVehiclesRefresh, VEHICLE_TYPE, vehicleLabel } from './useVehicles.ts';
import { VehicleForm } from './VehicleForm.tsx';
import { LoadError } from '~/components/LoadError.tsx';

export const VehicleNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <VehicleForm onSaved={(vehicle) => onCreated(vehicle.id)} onCancel={onCancel} />
);

export const VehicleTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const vehicle = useVehicle(contentId);

  if (vehicle.isPending) return <Skeleton className="h-4 w-32" />;

  return (
    <span className="truncate">
      {vehicle.data ? vehicleLabel(vehicle.data) : t('no-such-vehicle', 'No such vehicle')}
    </span>
  );
};

export const VehicleDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const vehicle = useVehicle(contentId);

  if (vehicle.isPending) return <Spinner area="lg" />;

  if (!vehicle.data)
    return vehicle.error ? (
      <LoadError error={vehicle.error} className="p-3" />
    ) : (
      <p role="alert" className="p-3 text-xs text-destructive">
        {t('no-such-vehicle', 'No such vehicle')}
      </p>
    );

  return <VehicleForm key={vehicle.data.updatedAt.toISOString()} vehicle={vehicle.data} />;
};

export const VehicleActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { askDelete } = useAsk();
  const { dismiss } = useOpenRecord();
  const refresh = useVehiclesRefresh();
  const { remove } = useRecordActions();
  const manages = useCan()(PERMISSIONS.tripManage);

  const removal = useMutation(
    orpc.vehicles.remove.mutationOptions({
      onSuccess: () => {
        dismiss({ contentType: VEHICLE_TYPE, contentId });
        refresh();
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  if (!manages) return null;

  const confirmed = () =>
    askDelete(
      t(
        'vehicle-delete-confirm',
        'Delete this vehicle? One that made trips can only go out of use.',
      ),
      () => removal.mutate({ id: contentId }),
    );

  return <PanelActions actions={[remove(confirmed, removal.isPending)]} />;
};
