import { IconAlertTriangle, IconPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Button, Empty, Spinner, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { LoadError } from '~/components/LoadError.tsx';
import { SettingsCard } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { AddDevice, type Adding } from './AddDevice.tsx';
import { DeviceRow } from './DeviceRow.tsx';
import { type Device, type Pos, useDevices, useNobodySignsIn, usePosRefresh } from './usePos.ts';

const NoDevices = () => {
  const { t } = useTranslation('retail');

  return (
    <Empty size="sm" variant="outline">
      <Empty.Header>
        <Empty.Title>{t('no-devices', 'No devices yet')}</Empty.Title>
        <Empty.Description>
          {t(
            'no-devices-hint',
            'A Windows computer, an Android tablet or a POS machine becomes a till here: press «Add a device» and open the link it gives on that device.',
          )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** The place's tills: each device set up here, whether it is connected, and setting up one more. */
export const PosDevices = ({ pos }: { pos: Pos }) => {
  const { t } = useTranslation('retail');
  const refresh = usePosRefresh();
  const devices = useDevices(pos.id);
  const manages = useCan()(PERMISSIONS.settingsManage);
  const nobody = useNobodySignsIn(pos);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [again, setAgain] = useState<Device | null>(null);
  const items = devices.data?.items;

  const add = useMutation(
    orpc.tillCredentials.addDevice.mutationOptions({
      onSuccess: async (setup) => {
        // The tills as they are now, before anyone has seen the code.
        const { data } = await devices.refetch();

        setAdding({ ...setup, before: data?.items });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  /** Makes a code: for a new device, or to bring a till back. */
  const connect = (device: Device | null) => {
    setAgain(device);
    add.mutate({ posId: pos.id });
  };

  return (
    <SettingsCard
      title={t('till-devices', 'Till devices')}
      description={t(
        'till-devices-hint',
        'Each device is a till of its own: it sells with no internet too, and sends its sales to erxes once it is back.',
      )}
    >
      {devices.isPending && <Spinner area="sm" />}
      {devices.error && <LoadError error={devices.error} />}
      {items?.length === 0 && <NoDevices />}
      <ul className="divide-y empty:hidden">
        {items?.map((device) => (
          <DeviceRow
            key={device.id}
            device={device}
            manages={manages}
            onConnectAgain={() => connect(device)}
          />
        ))}
      </ul>
      {manages && nobody && (
        <Alert variant="warning">
          <IconAlertTriangle aria-hidden />
          <Alert.Description>{nobody}</Alert.Description>
        </Alert>
      )}
      {manages && (
        <Button
          type="button"
          variant="secondary"
          disabled={add.isPending}
          onClick={() => connect(null)}
        >
          <IconPlus />
          {t('add-device', 'Add a device')}
        </Button>
      )}
      {adding && (
        <AddDevice
          pos={pos}
          adding={adding}
          again={again}
          onClose={() => {
            setAdding(null);
            refresh();
          }}
        />
      )}
    </SettingsCard>
  );
};
