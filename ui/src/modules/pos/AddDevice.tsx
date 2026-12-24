import { IconCircleCheck, IconCopy } from '@tabler/icons-react';
import { Button, Dialog, Empty, Input, Label, Spinner, toast, useFormat } from 'erxes-ui';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { type Device, type Pos, type Setup, useDevices, useNobodySignsIn } from './usePos.ts';

/** What sets a till up, and the tills there were before anyone saw it. */
export interface Adding extends Setup {
  before: Device[] | undefined;
}

/** How often the tills are read while someone waits for one to connect. */
const WATCH_EVERY = 2_000;

/** The till that connected since: a new one, or one that is back. */
const joinedSince = (before: Device[], now: Device[]) =>
  now.find((device) => {
    const known = before.find((one) => one.id === device.id);

    return !device.disconnectedAt && device.connectedAt.getTime() !== known?.connectedAt.getTime();
  });

/** The link three ways: a QR for a device with a camera, the link to send, and the code to type. */
const SetupLink = ({ code, link, expiresAt }: Setup) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();
  // The app asks for it beside a typed code: the link without the code.
  const address = link.replace(/^https:\/\//u, '').replace(/#.*$/u, '');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ variant: 'success', description: t('link-copied', 'Link copied') });
    } catch {
      toast({
        variant: 'destructive',
        description: t('copy-failed', 'Could not copy: select the link and copy it'),
      });
    }
  };

  return (
    <div className="grid items-center justify-items-center gap-5 sm:grid-cols-leading sm:justify-items-stretch">
      <QRCodeSVG
        value={link}
        size={184}
        marginSize={3}
        title={t('setup-qr', 'QR of the link')}
        className="rounded-md"
      />
      <div className="flex w-full min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="setup-link">{t('setup-link', 'Link')}</Label>
          <Input id="setup-link" readOnly value={link} onFocus={(event) => event.target.select()} />
          <Button type="button" variant="secondary" onClick={() => void copy()}>
            <IconCopy />
            {t('copy-link', 'Copy the link')}
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          <Label>{t('setup-code', 'Code, when it has to be typed')}</Label>
          <p className="font-mono text-2xl font-semibold tracking-wider select-all">
            {code.slice(0, 5)}-{code.slice(5)}
          </p>
          <p className="text-sm wrap-break-word select-text">
            {t('setup-address', 'Address')}: <span className="font-medium">{address}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {t('setup-until', 'For one device, until {{at}}', { at: dateTime(expiresAt) })}
          </p>
        </div>
      </div>
    </div>
  );
};

/** A till has connected: what its cashiers do next, or what stops them. */
const Joined = ({ pos, device }: { pos: Pos; device: Device }) => {
  const { t } = useTranslation('retail');
  const nobody = useNobodySignsIn(pos);

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconCircleCheck />
        </Empty.Media>
        <Empty.Title>
          {t('device-joined', 'Till {{number}} is connected', { number: device.number })}
        </Empty.Title>
        <Empty.Description>
          {nobody ??
            t('device-joined-hint', 'Cashiers sign in on it with their email and till password.')}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** Sets a device up as a till, or one that was disconnected again: what to open there, then that it
 * has connected. */
export const AddDevice = ({
  pos,
  adding: { before, ...setup },
  again,
  onClose,
}: {
  pos: Pos;
  adding: Adding;
  /** The till to bring back; null for a new one. */
  again: Device | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation('retail');
  const devices = useDevices(pos.id, WATCH_EVERY);
  const joined = before && joinedSince(before, devices.data?.items ?? []);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content className="max-w-xl" aria-live="polite">
        <Dialog.Header>
          <Dialog.Title>
            {again
              ? t('again-title', 'Connect till {{number}} again', { number: again.number })
              : t('add-device', 'Add a device')}
          </Dialog.Title>
          {!joined && (
            <Dialog.Description>
              {again
                ? t(
                    'again-hint',
                    'Open this link on the device that was till {{number}}, or scan the QR with it, and do step 2 there. It comes back with its number and the sales it kept.',
                    { number: again.number },
                  )
                : t(
                    'add-device-hint',
                    'Open this link on the device that will be a till, or scan the QR with it, and follow the two steps there.',
                  )}
            </Dialog.Description>
          )}
        </Dialog.Header>
        {joined ? (
          <Joined pos={pos} device={joined} />
        ) : (
          <>
            <SetupLink {...setup} />
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner size="sm" containerClassName="flex-none" />
              {t('device-waiting', 'Waiting for the device to connect…')}
            </p>
          </>
        )}
        <Dialog.Footer>
          <Button onClick={onClose}>{joined ? t('done', 'Done') : t('close', 'Close')}</Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};
