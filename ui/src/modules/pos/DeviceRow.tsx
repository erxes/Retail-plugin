import {
  IconBrandAndroid,
  IconBrandApple,
  IconBrandWindows,
  IconDeviceDesktop,
  IconPlugConnected,
  IconPlugConnectedX,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, toast, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PanelActions } from '~/components/PanelActions.tsx';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { type Device, usePosRefresh } from './usePos.ts';

const PLATFORMS = {
  windows: { name: 'Windows', icon: IconBrandWindows },
  android: { name: 'Android', icon: IconBrandAndroid },
  ios: { name: 'iPadOS', icon: IconBrandApple },
  mac: { name: 'Mac', icon: IconDeviceDesktop },
  linux: { name: 'Linux', icon: IconDeviceDesktop },
} as const;

/** Whether a till is connected now, and if not, since when. */
const DeviceState = ({ device }: { device: Device }) => {
  const { t } = useTranslation('retail');
  const { relative } = useFormat();

  if (device.disconnectedAt)
    return <Badge variant="muted">{t('device-off', 'Disconnected')}</Badge>;

  if (device.online) return <Badge variant="success">{t('device-online', 'Connected now')}</Badge>;

  return (
    <Badge variant="muted">
      {t('device-seen', 'Seen {{at}}', { at: relative(device.lastSeenAt) })}
    </Badge>
  );
};

/** Disconnects a till, asked first: what it sells from then on stays on it. */
const useDisconnect = (device: Device) => {
  const { t } = useTranslation('retail');
  const { ask } = useAsk();
  const refresh = usePosRefresh();

  const disconnect = useMutation(
    orpc.posDevices.disconnect.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return {
    disabled: disconnect.isPending,
    askFirst: () =>
      ask(
        {
          message: t(
            'disconnect-confirm',
            'Disconnect till {{number}}? Until it is connected again its sales stay on the device and don’t reach erxes. If the device was lost or stolen, set the cashiers new till passwords too.',
            { number: device.number },
          ),
          act: t('disconnect', 'Disconnect'),
          destructive: true,
        },
        () => disconnect.mutate({ id: device.id }),
      ),
  };
};

/** A till of the place: its number, the device it is, and whether it is connected. */
export const DeviceRow = ({
  device,
  manages,
  onConnectAgain,
}: {
  device: Device;
  manages: boolean;
  onConnectAgain: () => void;
}) => {
  const { t } = useTranslation('retail');
  const { disabled, askFirst } = useDisconnect(device);
  const { name, icon: PlatformIcon } = PLATFORMS[device.platform];

  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <PlatformIcon className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2 font-medium">
          {t('till-number', 'Till {{number}}', { number: device.number })}
          <DeviceState device={device} />
        </div>
        <p className="wrap-break-word text-muted-foreground">
          {[
            name,
            device.model,
            device.version && t('app-version', 'app {{version}}', { version: device.version }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {manages && (
        <PanelActions
          actions={[
            device.disconnectedAt !== null && {
              value: 'connect-again',
              icon: IconPlugConnected,
              label: t('connect-again', 'Connect again'),
              onSelect: onConnectAgain,
            },
            device.disconnectedAt === null && {
              value: 'disconnect',
              icon: IconPlugConnectedX,
              label: t('disconnect', 'Disconnect'),
              destructive: true,
              disabled,
              onSelect: askFirst,
            },
          ]}
        />
      )}
    </li>
  );
};
