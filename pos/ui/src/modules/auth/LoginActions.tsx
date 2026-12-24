import { IconAlertCircle } from '@tabler/icons-react';
import { Alert, Button, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { SyncConfig } from '@/modules/settings/SyncConfig';
import { configAtom } from '@/store/config.store';
import { onTillAtom } from '@/store/device.store';
import { AddPos } from './addPos';
import { SetUpOnTill } from './SetUpOnTill';
import { useRemovePos } from './useRemovePos';

const ACTION = 'min-w-28 flex-1';

/** What can be done to the till before anyone signs in, where it is this device's to do. */
export const LoginActions = () => {
  const onTill = useAtomValue(onTillAtom);
  const config = useAtomValue(configAtom);
  const { remove, removing, refusal } = useRemovePos();

  if (!onTill) return <SetUpOnTill className="text-center" />;

  return (
    <div className="grid gap-3">
      {refusal && (
        <Alert variant="destructive">
          <IconAlertCircle aria-hidden />
          <Alert.Description>{refusal}</Alert.Description>
        </Alert>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {config && config.users.length > 0 && (
          <SyncConfig variant="ghost" tone="muted" className={ACTION}>
            Тохиргоо татах
          </SyncConfig>
        )}
        <AddPos className={ACTION} />
        {remove && (
          <Button
            variant="ghost"
            tone="muted"
            className={ACTION}
            disabled={removing}
            onClick={remove}
          >
            {removing && <Spinner size="sm" />}
            Касс хасах
          </Button>
        )}
      </div>
    </div>
  );
};
