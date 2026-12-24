import { IconDownload } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Form, Switch } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { QRCodeSVG } from 'qrcode.react';
import type { TillApp } from '@/device/tillApp';
import { onError } from '@/lib/onError';
import { tillAppAtom } from '@/store/device.store';
import { PrinterSettings } from './PrinterSettings';
import { SettingsRow, SettingsRows } from './SettingsRow';
import { useInstallUpdate } from './useInstallUpdate';

const SHARING = ['sharing'];

/** Where another device opens this till: typed in its browser, or read with its camera. */
const Address = ({ address }: { address: string }) => (
  <li className="flex items-center gap-4">
    <span className="flex-none rounded border bg-background p-2">
      <QRCodeSVG value={address} size={80} />
    </span>
    <span className="min-w-0 font-medium break-all select-all">{address}</span>
  </li>
);

const SharingSettings = ({ sharing }: { sharing: NonNullable<TillApp['sharing']> }) => {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: SHARING, queryFn: sharing.read });

  const change = useMutation({
    mutationFn: sharing.change,
    onSuccess: (now) => queryClient.setQueryData(SHARING, now),
    onError: () => onError('Сольж чадсангүй. Аппыг хаагаад дахин нээгээд оролдоно уу.'),
  });

  return (
    <Form.Section
      title="Бусад төхөөрөмжөөс нээх"
      description="iPad эсвэл өөр компьютер энэ кассыг хөтчөөрөө нээж борлуулна. Баримт нь тэр төхөөрөмжөөсөө хэвлэгдэнэ, энэ кассын принтер дээр гарахгүй."
    >
      <SettingsRows>
        <SettingsRow
          title="Дэлгүүрийн сүлжээнд нээлттэй"
          description="Энэ компьютер асаалттай, апп нээлттэй байх үед ажиллана. Анх удаа асаахад Windows зөвшөөрөл асуувал «Allow» дарна уу."
          htmlFor="sharing"
          control={
            <Switch
              id="sharing"
              checked={data?.on ?? false}
              disabled={!data || change.isPending}
              onCheckedChange={(on) => change.mutate(on)}
            />
          }
        >
          {data?.on && (
            <>
              <p className="text-sm text-muted-foreground">
                {data.addresses.length > 0
                  ? 'Нэг сүлжээнд холбогдсон төхөөрөмжийнхөө хөтөч дээр энэ хаягийг нээнэ, эсвэл камераар нь уншуулна:'
                  : 'Энэ компьютер сүлжээнд холбогдоогүй байна. Wi-Fi эсвэл кабелиа холбоод дахин нээнэ үү.'}
              </p>
              <ul className="flex flex-col gap-3">
                {data.addresses.map((address) => (
                  <Address key={address} address={address} />
                ))}
              </ul>
            </>
          )}
        </SettingsRow>
      </SettingsRows>
    </Form.Section>
  );
};

const AppSettings = ({ app }: { app: TillApp }) => {
  const { version, install } = useInstallUpdate();

  return (
    <Form.Section title="Апп" description="erxes POS">
      <SettingsRows>
        <SettingsRow
          title="Хувилбар"
          description={
            version ? `Шинэ хувилбар ${version} бэлэн боллоо` : app.updates && 'Шинэ хувилбар алга'
          }
          control={
            <>
              <span className="text-sm tabular-nums">{app.version}</span>
              {version && (
                <Button onClick={install}>
                  <IconDownload />
                  Шинэчлэх
                </Button>
              )}
            </>
          }
        />
      </SettingsRows>
    </Form.Section>
  );
};

/** What is this device's own when the till runs in its app. */
export const DeviceSettings = () => {
  const app = useAtomValue(tillAppAtom);

  return (
    app && (
      <>
        <PrinterSettings app={app} />
        {app.sharing && <SharingSettings sharing={app.sharing} />}
        <AppSettings app={app} />
      </>
    )
  );
};
