import { IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  toast,
  useConfirm,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { useVehicle, useVehiclesRefresh, VEHICLE_TYPE, vehicleLabel } from './useVehicles.ts';
import { VehicleForm } from './VehicleForm.tsx';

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
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {vehicle.error?.message ?? t('no-such-vehicle', 'No such vehicle')}
      </p>
    );

  return <VehicleForm key={vehicle.data.updatedAt.toISOString()} vehicle={vehicle.data} />;
};

export const VehicleActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();
  const refresh = useVehiclesRefresh();
  const manages = useCan()(PERMISSIONS.tripManage);

  const remove = useMutation(
    orpc.vehicles.remove.mutationOptions({
      onSuccess: () => {
        dismiss({ contentType: VEHICLE_TYPE, contentId });
        refresh();
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  if (!manages) return null;

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t('delete', 'Delete')}
      disabled={remove.isPending}
      onClick={() =>
        void confirm({
          message: t(
            'vehicle-delete-confirm',
            'Delete this vehicle? One that made trips can only go out of use.',
          ),
        }).then(() => remove.mutate({ id: contentId }))
      }
    >
      <IconTrash />
    </Button>
  );
};
